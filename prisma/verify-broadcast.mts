/**
 * Data-layer checks for Messaging broadcasts.
 *
 * Runs the real send engine (`lib/messaging/broadcast.ts`) — including its
 * raw batched UPDATE — against the real database, with the SMS provider
 * stubbed, so nothing is texted. Also checks the constraints that keep a
 * message attached to exactly one thing, inside one school.
 *
 * Everything it creates, it removes again — on entry as well as exit, so an
 * interrupted run does not poison the next one.
 *
 *   node prisma/verify-broadcast.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { Gender, SmsCreditRequestStatus, SmsProviderKind, SmsStatus } from "../lib/generated/prisma/enums.ts";
import {
  createBroadcast,
  createRetries,
  deliverMessages,
  type OutgoingMessage,
} from "../lib/messaging/broadcast.ts";
import type { SmsProvider, SmsResult } from "../lib/messaging/provider.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const MARKER = "[verify-broadcast]";
const STUDENT_PREFIX = "ZZVB";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

async function mustReject(name: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    ok(name, false, "the write was ACCEPTED but should have been rejected");
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n").at(-1)! : String(error);
    ok(name, true, message.slice(0, 70));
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

async function cleanup() {
  await withRetry(() =>
    prisma.smsBroadcast.deleteMany({ where: { body: { startsWith: MARKER } } }),
  );
  await withRetry(() =>
    prisma.smsCreditRequest.deleteMany({ where: { note: { startsWith: MARKER } } }),
  );
  await withRetry(() =>
    prisma.student.deleteMany({ where: { studentNumber: { startsWith: STUDENT_PREFIX } } }),
  );
}

/** A provider that answers from a script and counts what it was asked. */
function stubProvider(answer: (to: string, call: number) => SmsResult) {
  const calls: string[] = [];

  const provider: SmsProvider = {
    name: "stub",
    async send({ to }) {
      calls.push(to);
      await new Promise((resolve) => setTimeout(resolve, 5));
      return answer(to, calls.length);
    },
  };

  return { provider, calls };
}

const phone = (n: number) => `+2507880${String(n).padStart(5, "0")}`;

const kigali = await prisma.school.findUniqueOrThrow({ where: { slug: "kigali-heights-academy" } });
const rwamagana = await prisma.school.findFirstOrThrow({ where: { id: { not: kigali.id } } });
const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@kigaliheights.demo" } });
const monitor = await prisma.user.findUniqueOrThrow({ where: { email: "monitor@sms.demo" } });

try {
  await cleanup();

  const student = await withRetry(() =>
    prisma.student.create({
      data: {
        schoolId: kigali.id,
        studentNumber: `${STUDENT_PREFIX}0001`,
        name: "Broadcast Verify",
        gender: Gender.FEMALE,
        dateOfBirth: new Date("2012-01-01T00:00:00Z"),
        admissionDate: new Date("2026-01-01T00:00:00Z"),
      },
    }),
  );

  // Sending draws on the wallet; this run gets its own grant, removed after.
  await withRetry(() =>
    prisma.smsCreditRequest.create({
      data: {
        schoolId: kigali.id,
        requestedQuantity: 1000,
        note: `${MARKER} grant`,
        requestedById: admin.id,
        status: SmsCreditRequestStatus.APPROVED,
        approvedQuantity: 1000,
        decidedById: monitor.id,
        decidedAt: new Date(),
      },
    }),
  );

  // -------------------------------------------------------------------------
  console.log("Migration backfill");

  const orphaned = await prisma.smsMessage.count({
    where: { disciplineRecordId: { not: null }, disciplineRecordSchoolId: null },
  });
  ok("every discipline notice has its school copy filled", orphaned === 0, `${orphaned} without`);

  const notices = await prisma.smsMessage.findMany({
    where: { disciplineRecordId: { not: null } },
    select: { disciplineRecord: { select: { id: true } } },
    take: 50,
  });
  ok(
    "discipline notices still resolve their record through the moved key",
    notices.every((notice) => notice.disciplineRecord !== null),
    `${notices.length} checked`,
  );

  // -------------------------------------------------------------------------
  console.log("Constraints");

  const foreign = await prisma.smsBroadcast.create({
    data: { schoolId: rwamagana.id, body: `${MARKER} other school`, requestedById: admin.id },
  });

  const base = {
    schoolId: kigali.id,
    studentId: student.id,
    // The student relation's own copy of the school (since account_link_sms).
    studentSchoolId: kigali.id,
    toPhone: phone(1),
    body: `${MARKER} constraint`,
    creditsCharged: 1,
    provider: SmsProviderKind.LOG,
    requestedById: admin.id,
  };

  await mustReject("a message about nothing is rejected", () =>
    prisma.smsMessage.create({ data: { ...base } }),
  );

  const own = await prisma.smsBroadcast.create({
    data: { schoolId: kigali.id, body: `${MARKER} own`, requestedById: admin.id },
  });

  await mustReject("a broadcast id without its school copy is rejected", () =>
    prisma.smsMessage.create({ data: { ...base, broadcastId: own.id } }),
  );

  await mustReject("a school copy that differs from schoolId is rejected", () =>
    prisma.smsMessage.create({
      data: { ...base, broadcastId: foreign.id, broadcastSchoolId: rwamagana.id },
    }),
  );

  await mustReject("another school's broadcast is rejected by the composite key", () =>
    prisma.smsMessage.create({
      data: { ...base, broadcastId: foreign.id, broadcastSchoolId: kigali.id },
    }),
  );

  const record = await prisma.disciplineRecord.findFirst({ where: { schoolId: kigali.id } });

  if (record) {
    await mustReject("a message about a record and a broadcast at once is rejected", () =>
      prisma.smsMessage.create({
        data: {
          ...base,
          broadcastId: own.id,
          broadcastSchoolId: kigali.id,
          disciplineRecordId: record.id,
          disciplineRecordSchoolId: kigali.id,
        },
      }),
    );
  } else {
    ok("a message about a record and a broadcast at once is rejected", false, "no discipline record to test with");
  }

  const legit = await prisma.smsMessage.create({
    data: { ...base, broadcastId: own.id, broadcastSchoolId: kigali.id },
  });
  ok("a well-formed broadcast message is accepted", Boolean(legit.id));

  // -------------------------------------------------------------------------
  console.log("createBroadcast");

  const COUNT = 45; // more than two write batches of 20
  const draft = {
    schoolId: kigali.id,
    body: `${MARKER} It's term's end; "quotes" and 'apostrophes' survive.`,
    requestedById: admin.id,
    provider: SmsProviderKind.LOG,
    recipients: Array.from({ length: COUNT }, (_, index) => ({
      studentId: student.id,
      to: phone(100 + index),
    })),
  };

  const createdResult = await createBroadcast(prisma, draft);
  if (!createdResult.ok) throw new Error(createdResult.error);
  const created = createdResult;
  const rows = await prisma.smsMessage.findMany({ where: { broadcastId: created.broadcastId } });

  ok("one row per recipient", rows.length === COUNT && created.messages.length === COUNT, `${rows.length}`);
  ok("every row starts PENDING", rows.every((row) => row.status === SmsStatus.PENDING));
  ok(
    "every row carries the school twice, the body and the requester",
    rows.every(
      (row) =>
        row.schoolId === kigali.id &&
        row.broadcastSchoolId === kigali.id &&
        row.disciplineRecordId === null &&
        row.body === draft.body &&
        row.requestedById === admin.id,
    ),
  );

  // -------------------------------------------------------------------------
  console.log("deliverMessages");

  // One row decided before delivery reaches it: the batch UPDATE must not move it.
  const preDecided = created.messages[3]!;
  await prisma.smsMessage.update({
    where: { id: preDecided.id },
    data: { status: SmsStatus.DELIVERED },
  });

  const failingNumber = phone(101);
  const awkwardError = `Can't reach 'this' number; "rejected" -- DROP TABLE nope`;

  const first = stubProvider((to) =>
    to === failingNumber
      ? { ok: false, error: awkwardError }
      : { ok: true, providerMessageId: `stub-${to}`, providerStatus: "queued" },
  );

  await deliverMessages(prisma, first.provider, created.messages);

  const after = await prisma.smsMessage.findMany({ where: { broadcastId: created.broadcastId } });
  const byPhone = new Map(after.map((row) => [row.toPhone, row]));
  const failedRow = byPhone.get(failingNumber)!;
  const sentRows = after.filter((row) => row.toPhone !== failingNumber && row.id !== preDecided.id);

  ok("the provider was asked once per message", first.calls.length === COUNT, `${first.calls.length}`);
  ok("nothing is left PENDING", after.every((row) => row.status !== SmsStatus.PENDING));
  ok(
    "accepted rows are SENT with sentAt, provider id and status",
    sentRows.every(
      (row) =>
        row.status === SmsStatus.SENT &&
        row.sentAt !== null &&
        row.providerMessageId === `stub-${row.toPhone}` &&
        row.providerStatus === "queued",
    ),
    `${sentRows.length} rows`,
  );
  ok(
    "a refused row is FAILED with the reason stored verbatim",
    failedRow.status === SmsStatus.FAILED && failedRow.failureReason === awkwardError && failedRow.sentAt === null,
    failedRow.failureReason ?? "",
  );
  ok(
    "a row already decided is not overwritten",
    byPhone.get(preDecided.toPhone)!.status === SmsStatus.DELIVERED,
  );
  const drift = Math.abs(sentRows[0]!.sentAt!.getTime() - Date.now());
  ok("sentAt is stored in UTC (within a few minutes of now)", drift < 5 * 60_000, `${Math.round(drift / 1000)}s`);

  // -------------------------------------------------------------------------
  console.log("createRetries");

  const retries = await createRetries(prisma, kigali.id, created.broadcastId, SmsProviderKind.LOG);
  ok(
    "a retry covers exactly the failed guardian",
    retries.ok && retries.messages.length === 1 && retries.messages[0]!.toPhone === failingNumber,
  );

  const pendingGuard = await createRetries(prisma, kigali.id, created.broadcastId, SmsProviderKind.LOG);
  ok(
    "a second retry is refused while the first is still PENDING",
    !pendingGuard.ok && /still being sent/.test(pendingGuard.error),
  );

  if (retries.ok) {
    const second = stubProvider(() => ({ ok: true, providerMessageId: "stub-retry", providerStatus: "queued" }));
    await deliverMessages(prisma, second.provider, retries.messages);

    const attempts = await prisma.smsMessage.findMany({
      where: { broadcastId: created.broadcastId, toPhone: failingNumber },
      orderBy: { createdAt: "asc" },
    });
    ok(
      "the retry is a second row; the failure stays on record",
      attempts.length === 2 &&
        attempts[0]!.status === SmsStatus.FAILED &&
        attempts[1]!.status === SmsStatus.SENT,
    );
    ok(
      "the retry is recorded under the failed attempt's sender",
      attempts.length === 2 && attempts[1]!.requestedById === attempts[0]!.requestedById,
    );
  }

  const nothingLeft = await createRetries(prisma, kigali.id, created.broadcastId, SmsProviderKind.LOG);
  ok("with nothing failed, a retry is refused", !nothingLeft.ok);

  const crossSchool = await createRetries(prisma, rwamagana.id, created.broadcastId, SmsProviderKind.LOG);
  ok("another school cannot retry this broadcast", !crossSchool.ok);

  // -------------------------------------------------------------------------
  console.log("Stopping on an account-level refusal");

  const doomedResult = await createBroadcast(prisma, {
    ...draft,
    body: `${MARKER} doomed`,
    recipients: Array.from({ length: 30 }, (_, index) => ({ studentId: student.id, to: phone(300 + index) })),
  });
  if (!doomedResult.ok) throw new Error(doomedResult.error);
  const doomed = doomedResult;

  const broke = stubProvider((_, call) =>
    call >= 2
      ? { ok: false, error: "SwiftQom rejected the request (HTTP 400): Not enough credit", stopsBatch: true }
      : { ok: true, providerMessageId: `stub-${call}`, providerStatus: "queued" },
  );

  await deliverMessages(prisma, broke.provider, doomed.messages as OutgoingMessage[]);

  const doomedRows = await prisma.smsMessage.findMany({ where: { broadcastId: doomed.broadcastId } });
  const unsent = doomedRows.filter((row) => row.failureReason?.startsWith("Not sent:"));

  ok(
    "sending stops early instead of asking once per guardian",
    broke.calls.length <= 2 + 4,
    `${broke.calls.length} requests for 30 messages`,
  );
  ok("nothing is left PENDING", doomedRows.every((row) => row.status !== SmsStatus.PENDING));
  ok(
    "the ones never attempted are FAILED with the account's reason",
    unsent.length === 30 - broke.calls.length &&
      unsent.every((row) => row.status === SmsStatus.FAILED && /Not enough credit/.test(row.failureReason!)),
    `${unsent.length} marked`,
  );
} finally {
  await cleanup().catch((error) => {
    console.error("CLEANUP FAILED — rows marked", MARKER, "may remain", error);
    fail += 1;
  });
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
