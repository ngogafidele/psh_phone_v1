/**
 * Data-layer checks for the SMS wallet.
 *
 * Runs the real wallet and broadcast code (`lib/messaging/wallet.ts`,
 * `lib/messaging/broadcast.ts`) against the real database: the derived
 * balance, the refund of never-accepted failures, the request constraints,
 * and that two sends racing for the last SMS cannot both spend it. Nothing is
 * sent — no provider is involved.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-wallet.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { Prisma, PrismaClient } from "../lib/generated/prisma/client.ts";
import { Gender, SmsCreditRequestStatus, SmsProviderKind, SmsStatus } from "../lib/generated/prisma/enums.ts";
import { createBroadcast, creditsFor } from "../lib/messaging/broadcast.ts";
import { reduceCredits, walletBalance } from "../lib/messaging/wallet.ts";
import {
  creditAllocationSchema,
  creditDecisionSchema,
  creditReductionSchema,
  creditRequestSchema,
} from "../lib/schemas/messaging.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const MARKER = "[verify-wallet]";
const STUDENT_NUMBER = "ZZVW0001";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

async function rejected(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) return error.code;
    return error instanceof Error ? error.message.split("\n").at(-1)!.slice(0, 60) : "error";
  }
}

async function withRetry<T>(work: () => Promise<T>, tries = 4): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_500 * attempt));
    }
  }
}

// A school with no history of its own, so balances are exact: created here,
// and deleted (cascading everything it owns) at the end.
async function cleanup() {
  await withRetry(() => prisma.school.deleteMany({ where: { slug: { startsWith: "zz-verify-wallet" } } }));
}

const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@kigaliheights.demo" } });
const monitor = await prisma.user.findUniqueOrThrow({ where: { email: "monitor@sms.demo" } });

try {
  await cleanup();

  const school = await prisma.school.create({
    data: {
      name: `${MARKER} School`,
      slug: "zz-verify-wallet",
      type: "PRIMARY",
      residency: "DAY",
      location: "Test",
      studentNumberPrefix: "ZZVW",
    },
  });
  const student = await prisma.student.create({
    data: {
      schoolId: school.id,
      studentNumber: STUDENT_NUMBER,
      name: "Check Wallet",
      gender: Gender.MALE,
      dateOfBirth: new Date("2014-01-01T00:00:00Z"),
      admissionDate: new Date("2026-01-01T00:00:00Z"),
    },
  });

  const draft = (count: number, body = `${MARKER} hello`) => ({
    schoolId: school.id,
    body,
    requestedById: admin.id,
    provider: SmsProviderKind.LOG,
    recipients: Array.from({ length: count }, (_, index) => ({
      studentId: student.id,
      to: `+2507881${String(index).padStart(5, "0")}`,
    })),
  });

  const decided = { decidedById: monitor.id, decidedAt: new Date() };

  // -------------------------------------------------------------------------
  console.log("Validation");

  ok("a request needs a positive whole number", !creditRequestSchema.safeParse({ quantity: "0" }).success && !creditRequestSchema.safeParse({ quantity: "2.5" }).success);
  ok("a request of 500 is accepted", creditRequestSchema.safeParse({ quantity: "500" }).success);
  ok("a rejection needs a reason", !creditDecisionSchema.safeParse({ requestId: "r", decision: "reject", decisionNote: " " }).success);
  ok(
    "an approval may grant a different amount",
    creditDecisionSchema.safeParse({ requestId: "r", decision: "approve", approvedQuantity: "300" }).success,
  );

  // -------------------------------------------------------------------------
  console.log("Request constraints");

  const base = { schoolId: school.id, requestedQuantity: 100, requestedById: admin.id, note: MARKER };

  ok("a request for 0 is rejected", (await rejected(() => prisma.smsCreditRequest.create({ data: { ...base, requestedQuantity: 0 } }))) !== null);
  ok(
    "approved without a quantity is rejected",
    (await rejected(() => prisma.smsCreditRequest.create({ data: { ...base, ...decided, status: SmsCreditRequestStatus.APPROVED } }))) !== null,
  );
  ok(
    "a pending request cannot carry a grant",
    (await rejected(() => prisma.smsCreditRequest.create({ data: { ...base, approvedQuantity: 5 } }))) !== null,
  );
  ok(
    "a decision without who and when is rejected",
    (await rejected(() => prisma.smsCreditRequest.create({ data: { ...base, status: SmsCreditRequestStatus.REJECTED } }))) !== null,
  );

  const open = await prisma.smsCreditRequest.create({ data: base });
  const second = await rejected(() => prisma.smsCreditRequest.create({ data: base }));
  ok("a second pending request is refused as a unique violation (P2002)", second === "P2002", String(second));

  // -------------------------------------------------------------------------
  console.log("Balance");

  ok("a new school starts empty", (await walletBalance(prisma, school.id)).balance === 0);

  const empty = await createBroadcast(prisma, draft(1));
  ok("sending from an empty wallet is refused", !empty.ok && /empty/.test(empty.error));
  ok("and writes nothing", (await prisma.smsBroadcast.count({ where: { schoolId: school.id } })) === 0);

  // Decide the open request the way the action does: only while PENDING.
  const approve = () =>
    prisma.smsCreditRequest.updateMany({
      where: { id: open.id, status: SmsCreditRequestStatus.PENDING },
      data: { ...decided, status: SmsCreditRequestStatus.APPROVED, approvedQuantity: 10 },
    });
  const [first, again] = await Promise.all([approve(), approve()]);
  ok("a request is granted once, however many times it is approved", first.count + again.count === 1);
  ok("approving 10 when 100 was asked gives 10", (await walletBalance(prisma, school.id)).balance === 10);

  const tooMany = await createBroadcast(prisma, draft(11));
  ok("sending more than the balance is refused", !tooMany.ok && /needs 11/.test(tooMany.error), !tooMany.ok ? tooMany.error : "");

  const long = "x".repeat(170);
  ok("a 170-character message costs 2 per guardian", creditsFor(long) === 2);
  ok("a 160-character message costs 1", creditsFor("x".repeat(160)) === 1);

  const sent = await createBroadcast(prisma, draft(3, long));
  ok("3 guardians x 2 parts are charged", sent.ok && sent.charged === 6);
  ok("leaving 4", (await walletBalance(prisma, school.id)).balance === 4);

  // -------------------------------------------------------------------------
  console.log("Refunds");

  if (sent.ok) {
    const [a, b] = sent.messages;
    await prisma.smsMessage.update({ where: { id: a!.id }, data: { status: SmsStatus.FAILED } });
    ok("a message refused at send is refunded", (await walletBalance(prisma, school.id)).balance === 6);

    await prisma.smsMessage.update({ where: { id: b!.id }, data: { status: SmsStatus.FAILED, sentAt: new Date() } });
    // Refunded since 2026-10-27; it stayed charged before.
    ok("a message accepted and later undelivered is refunded", (await walletBalance(prisma, school.id)).balance === 8);
  }

  // -------------------------------------------------------------------------
  console.log("Racing for the last SMS");

  // 8 left. Two sends of 6 at once: without the lock both would read 8.
  const racers = await Promise.all([createBroadcast(prisma, draft(6)), createBroadcast(prisma, draft(6))]);
  const won = racers.filter((result) => result.ok).length;
  const after = await walletBalance(prisma, school.id);
  ok("exactly one of two concurrent sends gets through", won === 1, `${won} succeeded`);
  ok("the wallet never goes below zero", after.balance === 2, `balance ${after.balance}`);

  // -------------------------------------------------------------------------
  console.log("Allocations");

  ok("an allocation needs a school", !creditAllocationSchema.safeParse({ schoolId: " ", quantity: "5" }).success);
  ok("an allocation of 250 is accepted", creditAllocationSchema.safeParse({ schoolId: school.id, quantity: "250" }).success);

  const allocation = { ...base, requestedById: monitor.id, note: null, isAllocation: true };

  ok(
    "a pending allocation is rejected",
    (await rejected(() => prisma.smsCreditRequest.create({ data: allocation }))) !== null,
  );
  ok(
    "a rejected allocation is rejected",
    (await rejected(() =>
      prisma.smsCreditRequest.create({ data: { ...allocation, ...decided, status: SmsCreditRequestStatus.REJECTED } }),
    )) !== null,
  );

  // Shaped exactly as allocateCreditAction writes it, while the school has a
  // request of its own open: the two must not collide.
  const asked = await prisma.smsCreditRequest.create({ data: base });
  await prisma.smsCreditRequest.create({
    data: {
      ...allocation,
      ...decided,
      status: SmsCreditRequestStatus.APPROVED,
      requestedQuantity: 5,
      approvedQuantity: 5,
      decisionNote: MARKER,
    },
  });
  ok("an allocation adds to the balance", (await walletBalance(prisma, school.id)).balance === 7);
  ok(
    "and leaves the school's open request waiting",
    (await prisma.smsCreditRequest.findUniqueOrThrow({ where: { id: asked.id } })).status ===
      SmsCreditRequestStatus.PENDING,
  );

  // -------------------------------------------------------------------------
  console.log("Reductions");

  ok("a reduction needs a reason", !creditReductionSchema.safeParse({ schoolId: school.id, quantity: "3", note: " " }).success);
  ok("a reduction of 3 with a reason is accepted", creditReductionSchema.safeParse({ schoolId: school.id, quantity: "3", note: "x" }).success);

  const approvedRow = { ...base, ...decided, status: SmsCreditRequestStatus.APPROVED, decisionNote: MARKER };
  ok(
    "a school's own request cannot be approved for a negative amount",
    (await rejected(() => prisma.smsCreditRequest.create({ data: { ...approvedRow, approvedQuantity: -5 } }))) !== null,
  );
  ok(
    "an allocation's two amounts must agree",
    (await rejected(() =>
      prisma.smsCreditRequest.create({
        data: { ...approvedRow, ...allocation, status: SmsCreditRequestStatus.APPROVED, requestedQuantity: 5, approvedQuantity: 4 },
      }),
    )) !== null,
  );

  const reduce = (quantity: number) =>
    prisma.$transaction((tx) =>
      reduceCredits(tx, { schoolId: school.id, quantity, monitorId: monitor.id, note: MARKER }),
    );

  const tooMuch = await reduce(8);
  ok("taking back more than is unused is refused", !tooMuch.ok && tooMuch.balance === 7);
  ok("and writes nothing", (await walletBalance(prisma, school.id)).balance === 7);

  const taken = await reduce(3);
  ok("a reduction lowers the balance", taken.ok && taken.balanceAfter === 4 && (await walletBalance(prisma, school.id)).balance === 4);
  const written = await prisma.smsCreditRequest.findFirst({
    where: { schoolId: school.id, isAllocation: true, approvedQuantity: { lt: 0 } },
  });
  ok(
    "recorded as an approved allocation of -3, the monitor as both parties",
    written?.approvedQuantity === -3 &&
      written.requestedQuantity === 3 &&
      written.requestedById === monitor.id &&
      written.decidedById === monitor.id,
  );

  // Two monitors taking the whole remaining balance at once: the School row
  // lock lets one through, and the wallet does not go negative.
  const reducers = await Promise.all([reduce(4), reduce(4)]);
  const reducedOnce = reducers.filter((result) => result.ok).length;
  const afterRace = await walletBalance(prisma, school.id);
  ok("exactly one of two concurrent reductions gets through", reducedOnce === 1, `${reducedOnce} succeeded`);
  ok("and the wallet ends at zero, not below", afterRace.balance === 0, `balance ${afterRace.balance}`);
  ok("an empty wallet cannot be reduced", !(await reduce(1)).ok);
} finally {
  await cleanup().catch((error) => {
    console.error("CLEANUP FAILED — school zz-verify-wallet may remain", error);
    fail += 1;
  });
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
