/**
 * Data-layer checks for Check all on Messaging (`lib/messaging/check-all.ts`).
 *
 * Runs the real query and run against the real database, with the
 * provider's answer stubbed, so nothing is asked of SwiftQom. The queries are
 * narrowed to this script's own messages, so real messages are never touched.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-check-all.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { Gender, SmsProviderKind, SmsStatus } from "../lib/generated/prisma/enums.ts";
import {
  CHECK_ALL_LIMIT,
  countStillSent,
  getCheckAllRun,
  runCheckAll,
  startCheckAll,
  type CheckForAll,
} from "../lib/messaging/check-all.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const MARKER = "[verify-check-all]";
const STUDENT_PREFIX = "ZZCA";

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
const other = await prisma.school.findFirstOrThrow({ where: { id: { not: kigali.id } } });
const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@kigaliheights.demo" } });

const now = Date.now();
const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000);

/** A student and a broadcast to hang messages on, in one school. */
async function fixtures(schoolId: string, n: number) {
  const student = await withRetry(() =>
    prisma.student.create({
      data: {
        schoolId,
        studentNumber: `${STUDENT_PREFIX}000${n}`,
        name: "Check All Verify",
        gender: Gender.FEMALE,
        admissionDate: new Date("2026-01-01T00:00:00Z"),
      },
    }),
  );
  const broadcast = await withRetry(() =>
    prisma.smsBroadcast.create({
      data: { schoolId, body: `${MARKER} fixtures`, requestedById: admin.id },
    }),
  );

  return (name: string, fields: Record<string, unknown>) => ({
    schoolId,
    studentId: student.id,
    studentSchoolId: schoolId,
    broadcastId: broadcast.id,
    broadcastSchoolId: schoolId,
    toPhone: "+250788000002",
    body: `${MARKER} ${name}`,
    creditsCharged: 0,
    provider: SmsProviderKind.SWIFTQOM,
    requestedById: admin.id,
    ...fields,
  });
}

try {
  await cleanup();

  const inKigali = await fixtures(kigali.id, 1);
  const inOther = await fixtures(other.id, 2);

  const sent = (minutes: number, extra: Record<string, unknown> = {}) => ({
    status: SmsStatus.SENT,
    providerMessageId: crypto.randomUUID(),
    sentAt: minutesAgo(minutes),
    ...extra,
  });

  await withRetry(() =>
    prisma.smsMessage.createMany({
      data: [
        inKigali("never-checked-old", sent(300)),
        inKigali("checked-before", sent(200, { statusCheckedAt: minutesAgo(199), providerStatus: "sent" })),
        inKigali("never-checked-new", sent(100)),
        inKigali("thrower", sent(90)),
        inKigali("no-provider-id", { status: SmsStatus.SENT, providerMessageId: null, sentAt: minutesAgo(250) }),
        inKigali("delivered", { ...sent(250), status: SmsStatus.DELIVERED, deliveredAt: minutesAgo(249) }),
        inKigali("pending", { status: SmsStatus.PENDING }),
        inOther("other-school", sent(400)),
      ],
    }),
  );

  const rows = await prisma.smsMessage.findMany({
    where: { body: { startsWith: MARKER } },
    select: { id: true, body: true },
  });
  const ids = Object.fromEntries(rows.map((row) => [row.body.slice(MARKER.length + 1), row.id]));
  const nameOf = Object.fromEntries(rows.map((row) => [row.id, row.body.slice(MARKER.length + 1)]));
  const fixtureIds = rows.map((row) => row.id);

  /** The real queries, narrowed to this script's messages. */
  const scoped = {
    smsMessage: {
      findMany: (args: Parameters<PrismaClient["smsMessage"]["findMany"]>[0]) =>
        prisma.smsMessage.findMany({ ...args, where: { AND: [args?.where ?? {}, { id: { in: fixtureIds } }] } }),
      count: (args: Parameters<PrismaClient["smsMessage"]["count"]>[0]) =>
        prisma.smsMessage.count({ ...args, where: { AND: [args?.where ?? {}, { id: { in: fixtureIds } }] } }),
    },
  } as unknown as PrismaClient;

  /** As checkSmsDelivery would, with SwiftQom's answers scripted per message. */
  const answers: Record<string, SmsStatus | Error> = {
    "never-checked-old": SmsStatus.DELIVERED,
    "checked-before": SmsStatus.FAILED,
    "never-checked-new": SmsStatus.SENT,
    thrower: new Error("ETIMEDOUT"),
  };
  const asked: string[] = [];
  const check: CheckForAll = async (schoolId, id) => {
    const name = nameOf[id];
    asked.push(name);
    const answer = answers[name];
    if (answer instanceof Error) throw answer;
    await prisma.smsMessage.updateMany({
      where: { id, schoolId, status: SmsStatus.SENT },
      data: { status: answer, statusCheckedAt: new Date() },
    });
    return { ok: true, status: answer };
  };

  // -------------------------------------------------------------------------
  console.log("What Check all asks about");

  const count = await countStillSent(scoped, kigali.id);
  ok("counts this school's Accepted messages with a provider id", count === 4, `${count}`);

  const started = await startCheckAll(scoped, kigali.id);
  const order = started.ok ? started.ids.map((id) => nameOf[id]) : [];
  ok(
    "every message still Accepted, checked before or not, oldest first",
    started.ok &&
      order.join() === "never-checked-old,checked-before,never-checked-new,thrower" &&
      started.remaining === 0,
    order.join(),
  );
  ok("not another school's, nor one without a provider id", !order.includes("other-school") && !order.includes("no-provider-id"));

  const second = await startCheckAll(scoped, kigali.id);
  ok("a second press while it runs is refused", !second.ok, second.ok ? "" : second.error);

  // -------------------------------------------------------------------------
  console.log("The run");

  if (started.ok) await runCheckAll(check, kigali.id, started.ids);

  const run = getCheckAllRun(kigali.id);
  ok(
    "it counts what came back, and a check that throws does not stop it",
    run !== null &&
      run.finishedAt !== null &&
      run.total === 4 &&
      run.done === 4 &&
      run.delivered === 1 &&
      run.failed === 1,
    run ? `total ${run.total}, done ${run.done}, delivered ${run.delivered}, failed ${run.failed}` : "no run",
  );

  const after = await prisma.smsMessage.findMany({
    where: { id: { in: [ids["never-checked-old"], ids["checked-before"], ids["never-checked-new"], ids["thrower"]] } },
    select: { id: true, status: true },
  });
  const statusOf = Object.fromEntries(after.map((row) => [nameOf[row.id], row.status]));
  ok(
    "rows took the provider's answers",
    statusOf["never-checked-old"] === SmsStatus.DELIVERED &&
      statusOf["checked-before"] === SmsStatus.FAILED &&
      statusOf["never-checked-new"] === SmsStatus.SENT &&
      statusOf["thrower"] === SmsStatus.SENT,
    JSON.stringify(statusOf),
  );

  // -------------------------------------------------------------------------
  console.log("After it finishes");

  const again = await startCheckAll(scoped, kigali.id);
  ok(
    "it can be pressed again, for what is still Accepted",
    again.ok && again.ids.length === 2,
    again.ok ? again.ids.map((id) => nameOf[id]).join() : again.error,
  );
  if (again.ok) await runCheckAll(async () => ({ ok: true, status: SmsStatus.DELIVERED }), kigali.id, again.ids);

  await prisma.smsMessage.updateMany({
    where: { id: { in: fixtureIds }, schoolId: kigali.id, status: SmsStatus.SENT },
    data: { status: SmsStatus.DELIVERED },
  });
  const lastRun = getCheckAllRun(kigali.id);
  const nothing = await startCheckAll(scoped, kigali.id);
  ok("with nothing Accepted it is refused", !nothing.ok, nothing.ok ? "" : nothing.error);
  ok("and the last run's summary is kept", getCheckAllRun(kigali.id) === lastRun);

  // -------------------------------------------------------------------------
  console.log("The limit per press");

  await withRetry(() =>
    prisma.smsMessage.createMany({
      data: Array.from({ length: CHECK_ALL_LIMIT + 2 }, (_, i) =>
        inKigali(`bulk-${String(i).padStart(3, "0")}`, sent(1_000 - i)),
      ),
    }),
  );
  const bulk = await prisma.smsMessage.findMany({
    where: { body: { startsWith: `${MARKER} bulk-` } },
    select: { id: true, body: true },
  });
  fixtureIds.push(...bulk.map((row) => row.id));

  const limited = await startCheckAll(scoped, kigali.id);
  ok(
    `at most ${CHECK_ALL_LIMIT} a press, oldest first, the rest counted`,
    limited.ok &&
      limited.ids.length === CHECK_ALL_LIMIT &&
      limited.remaining === 2 &&
      bulk.find((row) => row.id === limited.ids[0])?.body.endsWith("bulk-000") === true,
    limited.ok ? `${limited.ids.length} now, ${limited.remaining} left` : limited.error,
  );
} finally {
  await cleanup().catch((error) => console.error("cleanup failed", error));
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
