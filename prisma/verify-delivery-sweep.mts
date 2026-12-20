/**
 * Data-layer checks for the automatic delivery check
 * (`lib/messaging/delivery-sweep.ts`).
 *
 * Runs the real queries and the real sweep against the real database, with
 * the provider's check stubbed, so nothing is asked of SwiftQom or Pindo. The
 * sweep's queries are narrowed to this script's own messages, so real
 * messages are never touched.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-delivery-sweep.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { Gender, SmsProviderKind, SmsStatus } from "../lib/generated/prisma/enums.ts";
import {
  CHECKS_PER_TICK,
  awaitingCheckWhere,
  dueForCheckWhere,
  sweepDeliveries,
  type CheckOne,
} from "../lib/messaging/delivery-sweep.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const MARKER = "[verify-delivery-sweep]";
const STUDENT_PREFIX = "ZZDS";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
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
    prisma.student.deleteMany({ where: { studentNumber: { startsWith: STUDENT_PREFIX } } }),
  );
}

const kigali = await prisma.school.findUniqueOrThrow({ where: { slug: "kigali-heights-academy" } });
const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@kigaliheights.demo" } });

const now = new Date();
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

try {
  await cleanup();

  const student = await withRetry(() =>
    prisma.student.create({
      data: {
        schoolId: kigali.id,
        studentNumber: `${STUDENT_PREFIX}0001`,
        name: "Delivery Sweep Verify",
        gender: Gender.MALE,
        admissionDate: new Date("2026-01-01T00:00:00Z"),
      },
    }),
  );

  const broadcast = await withRetry(() =>
    prisma.smsBroadcast.create({
      data: { schoolId: kigali.id, body: `${MARKER} fixtures`, requestedById: admin.id },
    }),
  );

  const swift = SmsProviderKind.SWIFTQOM;
  const pindo = SmsProviderKind.PINDO;
  const sent = (provider: SmsProviderKind, minutes: number, checkedMinutesAgo?: number) => ({
    provider,
    status: SmsStatus.SENT,
    providerMessageId: crypto.randomUUID() as string | null,
    sentAt: minutesAgo(minutes) as Date | null,
    statusCheckedAt: checkedMinutesAgo === undefined ? null : minutesAgo(checkedMinutesAgo),
  });

  /** One message per case, named by what the sweep should make of it. */
  const cases = {
    pindoRecheckDue: sent(pindo, 180, 120),
    dueOldest: sent(swift, 30),
    dueNext: sent(swift, 20),
    pindoDue: sent(pindo, 15),
    dueThird: sent(swift, 10),
    young: { ...sent(swift, 0), sentAt: new Date(now.getTime() - 20_000) },
    pindoYoung: sent(pindo, 5),
    pindoCheckedRecently: sent(pindo, 35, 10),
    checkedByHand: sent(swift, 15, 14),
    noProviderId: { ...sent(swift, 15), providerMessageId: null },
    tooOld: sent(swift, 25 * 60),
    pindoTooOld: sent(pindo, 25 * 60),
    delivered: { ...sent(pindo, 15), status: SmsStatus.DELIVERED, deliveredAt: minutesAgo(14) },
    failed: {
      ...sent(swift, 0),
      status: SmsStatus.FAILED,
      providerMessageId: null,
      sentAt: null,
      failureReason: MARKER,
    },
    pending: { ...sent(pindo, 0), status: SmsStatus.PENDING, providerMessageId: null, sentAt: null },
  };

  const ids: Record<string, string> = {};

  for (const [name, fields] of Object.entries(cases)) {
    const message = await withRetry(() =>
      prisma.smsMessage.create({
        data: {
          schoolId: kigali.id,
          studentId: student.id,
          studentSchoolId: kigali.id,
          broadcastId: broadcast.id,
          broadcastSchoolId: kigali.id,
          toPhone: "+250788000001",
          body: `${MARKER} ${name}`,
          creditsCharged: 0,
          requestedById: admin.id,
          ...fields,
        },
      }),
    );
    ids[name] = message.id;
  }

  const nameOf = Object.fromEntries(Object.entries(ids).map(([name, id]) => [id, name]));
  const fixtureIds = Object.values(ids);

  // The sweep's own queries, narrowed to this script's messages.
  const scoped = {
    smsMessage: {
      findMany: (args: Parameters<PrismaClient["smsMessage"]["findMany"]>[0]) =>
        prisma.smsMessage.findMany({
          ...args,
          where: { AND: [args?.where ?? {}, { id: { in: fixtureIds } }] },
        }),
    },
  } as unknown as PrismaClient;

  /** The time the stubbed check records, moved forward with the sweep's. */
  let clock = now;

  /**
   * Does what checkSmsDelivery does to the row, as if the provider said
   * delivered — except `pindoCheckedRecently`, which stays ACCEPTED, as a
   * Pindo text to a switched-off phone would.
   */
  const asked: string[] = [];
  const check: CheckOne = async (schoolId, id) => {
    asked.push(nameOf[id] ?? id);
    await prisma.smsMessage.updateMany({
      where: { id, schoolId, status: SmsStatus.SENT },
      data:
        nameOf[id] === "pindoCheckedRecently"
          ? { providerStatus: "ACCEPTED", statusCheckedAt: clock }
          : { status: SmsStatus.DELIVERED, deliveredAt: clock, statusCheckedAt: clock },
    });
    return { ok: true };
  };

  const namesIn = async (where: object) =>
    (
      await prisma.smsMessage.findMany({
        where: { AND: [where, { id: { in: fixtureIds } }] },
        select: { id: true },
      })
    )
      .map((row) => nameOf[row.id])
      .sort()
      .join(", ");

  // -------------------------------------------------------------------------
  console.log("Which messages wait for the automatic check");

  const waitingNames = await namesIn(awaitingCheckWhere(now));
  ok(
    "SwiftQom messages never checked and Pindo messages still SENT, from the last day",
    waitingNames ===
      "dueNext, dueOldest, dueThird, pindoCheckedRecently, pindoDue, pindoRecheckDue, pindoYoung, young",
    waitingNames,
  );

  const dueNames = await namesIn(dueForCheckWhere(now));
  ok(
    "due now: SwiftQom after a minute, Pindo after ten minutes and an hour after its last check",
    dueNames === "dueNext, dueOldest, dueThird, pindoDue, pindoRecheckDue",
    dueNames,
  );

  // -------------------------------------------------------------------------
  console.log("The sweep, tick by tick");

  const tick = async (ms: number) => {
    asked.length = 0;
    clock = new Date(now.getTime() + ms);
    return withRetry(() => sweepDeliveries(scoped, check, clock));
  };
  const inSeconds = (result: { nextCheckAt: Date | null }) =>
    result.nextCheckAt ? Math.round((result.nextCheckAt.getTime() - now.getTime()) / 1000) : null;

  const first = await tick(0);
  ok(
    `the first tick checks the ${CHECKS_PER_TICK} oldest due, of either provider`,
    asked.join() === "pindoRecheckDue,dueOldest" && first.checked === 2 && !first.idle,
    asked.join(),
  );

  const second = await tick(0);
  ok("the next tick, the next two", asked.join() === "dueNext,pindoDue" && !second.idle, asked.join());

  const third = await tick(0);
  ok(
    "then the last one due, and it sleeps until the young SwiftQom message is a minute old",
    asked.join() === "dueThird" && inSeconds(third) === 40,
    `${asked.join()}; next in ${inSeconds(third)}s`,
  );

  const fourth = await tick(60_000);
  ok(
    "a minute later it is checked; next, the young Pindo message at ten minutes",
    asked.join() === "young" && inSeconds(fourth) === 5 * 60,
    `${asked.join()}; next in ${inSeconds(fourth)}s`,
  );

  const fifth = await tick(5 * 60_000);
  ok(
    "the young Pindo message is checked at ten minutes; next, the one checked ten minutes ago, an hour after that check",
    asked.join() === "pindoYoung" && inSeconds(fifth) === 50 * 60,
    `${asked.join()}; next in ${inSeconds(fifth)}s`,
  );

  const sixth = await tick(50 * 60_000);
  ok(
    "a Pindo message still ACCEPTED is asked again, then waits another hour",
    asked.join() === "pindoCheckedRecently" && inSeconds(sixth) === 110 * 60,
    `${asked.join()}; next in ${inSeconds(sixth)}s`,
  );

  const seventh = await tick(51 * 60_000);
  ok("nothing is asked before then", asked.length === 0 && !seventh.idle);

  const untouched = await prisma.smsMessage.findMany({
    where: { id: { in: [ids.checkedByHand!, ids.noProviderId!, ids.tooOld!, ids.pindoTooOld!] } },
    select: { status: true },
  });
  ok(
    "messages it should leave alone are still SENT",
    untouched.length === 4 && untouched.every((row) => row.status === SmsStatus.SENT),
  );

  await prisma.smsMessage.update({
    where: { id: ids.pindoCheckedRecently! },
    data: { status: SmsStatus.DELIVERED },
  });
  const last = await tick(52 * 60_000);
  ok("with nothing left waiting, the sweep goes idle", last.idle && last.nextCheckAt === null);
} finally {
  await cleanup().catch((error) => console.error("cleanup failed", error));
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
