/**
 * Data-layer checks for the SMS provider switch and Pindo's delivery reports
 * (2026-11-03): the migration's backfill, the one-row setting, which provider
 * is active, and what a delivery report may change.
 *
 * Nothing is sent and no provider is asked. The setting row is put back as it
 * was found, and every message this creates is removed, on entry as on exit.
 *
 *   node prisma/verify-sms-provider.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { Gender, SmsProviderKind, SmsStatus } from "../lib/generated/prisma/enums.ts";
import { getActiveSmsProviderKind } from "../lib/messaging/index.ts";
import { applyPindoReport } from "../lib/messaging/delivery-report.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const MARKER = "[verify-sms-provider]";
const STUDENT_PREFIX = "ZZSP";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

async function rejects(work: () => Promise<unknown>) {
  try {
    await work();
    return false;
  } catch {
    return true;
  }
}

async function cleanup() {
  await prisma.smsBroadcast.deleteMany({ where: { body: { startsWith: MARKER } } });
  await prisma.student.deleteMany({ where: { studentNumber: { startsWith: STUDENT_PREFIX } } });
}

const kigali = await prisma.school.findUniqueOrThrow({ where: { slug: "kigali-heights-academy" } });
const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@kigaliheights.demo" } });

const savedSetting = await prisma.smsProviderSetting.findUnique({ where: { id: 1 } });
const savedEnv = {
  SWIFTQOM_API_KEY: process.env.SWIFTQOM_API_KEY,
  PINDO_API_TOKEN: process.env.PINDO_API_TOKEN,
  PINDO_SENDER_ID: process.env.PINDO_SENDER_ID,
};

function setEnv(values: Partial<Record<keyof typeof savedEnv, string>>) {
  for (const key of Object.keys(savedEnv) as (keyof typeof savedEnv)[]) {
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
}

try {
  await cleanup();

  // -------------------------------------------------------------------------
  console.log("The migration");

  const logWithId = await prisma.smsMessage.count({
    where: { provider: SmsProviderKind.LOG, providerMessageId: { not: null } },
  });
  ok("no logged message carries a provider id", logWithId === 0, `${logWithId}`);

  ok(
    "the setting holds one row at most",
    await rejects(() =>
      prisma.$executeRaw`INSERT INTO "SmsProviderSetting" ("id", "provider", "changedById", "updatedAt")
        VALUES (2, 'PINDO', ${admin.id}, now())`,
    ),
  );

  // -------------------------------------------------------------------------
  console.log("Which provider is active");

  await prisma.smsProviderSetting.deleteMany({});

  setEnv({});
  ok("nothing configured: the log", (await getActiveSmsProviderKind(prisma)) === SmsProviderKind.LOG);

  setEnv({ SWIFTQOM_API_KEY: "k", PINDO_API_TOKEN: "t", PINDO_SENDER_ID: "PindoTest" });
  ok(
    "no choice made: SwiftQom first",
    (await getActiveSmsProviderKind(prisma)) === SmsProviderKind.SWIFTQOM,
  );

  setEnv({ PINDO_API_TOKEN: "t", PINDO_SENDER_ID: "PindoTest" });
  ok(
    "no choice, only Pindo configured: Pindo",
    (await getActiveSmsProviderKind(prisma)) === SmsProviderKind.PINDO,
  );

  setEnv({ SWIFTQOM_API_KEY: "k", PINDO_API_TOKEN: "t", PINDO_SENDER_ID: "PindoTest" });
  await prisma.smsProviderSetting.create({
    data: { id: 1, provider: SmsProviderKind.PINDO, changedById: admin.id },
  });
  ok("Pindo chosen: Pindo", (await getActiveSmsProviderKind(prisma)) === SmsProviderKind.PINDO);

  setEnv({ SWIFTQOM_API_KEY: "k", PINDO_API_TOKEN: "t" });
  ok(
    "Pindo chosen but without its sender ID: back to SwiftQom",
    (await getActiveSmsProviderKind(prisma)) === SmsProviderKind.SWIFTQOM,
  );

  // -------------------------------------------------------------------------
  console.log("Pindo delivery reports");

  const student = await prisma.student.create({
    data: {
      schoolId: kigali.id,
      studentNumber: `${STUDENT_PREFIX}0001`,
      name: "SMS Provider Verify",
      gender: Gender.FEMALE,
      admissionDate: new Date("2026-01-01T00:00:00Z"),
    },
  });
  const broadcast = await prisma.smsBroadcast.create({
    data: { schoolId: kigali.id, body: `${MARKER} fixtures`, requestedById: admin.id },
  });

  const message = (provider: SmsProviderKind, providerMessageId: string, status: SmsStatus = SmsStatus.SENT) =>
    prisma.smsMessage.create({
      data: {
        schoolId: kigali.id,
        studentId: student.id,
        studentSchoolId: kigali.id,
        broadcastId: broadcast.id,
        broadcastSchoolId: kigali.id,
        toPhone: "+250788000002",
        body: `${MARKER} ${providerMessageId}`,
        creditsCharged: 1,
        requestedById: admin.id,
        provider,
        providerMessageId,
        status,
        sentAt: new Date(),
      },
    });

  const tag = crypto.randomUUID().slice(0, 8);
  const delivered = await message(SmsProviderKind.PINDO, `out_sms_${tag}_A`);
  const accepted = await message(SmsProviderKind.PINDO, `out_sms_${tag}_B`);
  const undelivered = await message(SmsProviderKind.PINDO, `out_sms_${tag}_C`);
  const settled = await message(SmsProviderKind.PINDO, `out_sms_${tag}_D`, SmsStatus.FAILED);
  const swiftQom = await message(SmsProviderKind.SWIFTQOM, `out_sms_${tag}_E`);

  const now = new Date();
  const read = (id: string) => prisma.smsMessage.findUniqueOrThrow({ where: { id } });

  const movedA = await applyPindoReport(prisma, { smsId: `out_sms_${tag}_A`, status: "DELIVRD" }, now);
  const a = await read(delivered.id);
  ok(
    "DELIVRD marks it delivered",
    movedA === 1 && a.status === SmsStatus.DELIVERED && a.providerStatus === "DELIVRD" && a.deliveredAt !== null,
  );

  const movedB = await applyPindoReport(prisma, { smsId: `out_sms_${tag}_B`, status: "ACCEPTED" }, now);
  const b = await read(accepted.id);
  ok(
    "ACCEPTED is recorded, settles nothing, and leaves the fallback check due",
    movedB === 1 && b.status === SmsStatus.SENT && b.providerStatus === "ACCEPTED" && b.statusCheckedAt === null,
  );

  await applyPindoReport(prisma, { smsId: `out_sms_${tag}_C`, status: "UNDELIV" }, now);
  const c = await read(undelivered.id);
  ok(
    "UNDELIV marks it failed, with a reason",
    c.status === SmsStatus.FAILED && c.failureReason !== null,
  );

  const movedD = await applyPindoReport(prisma, { smsId: `out_sms_${tag}_D`, status: "DELIVRD" }, now);
  ok(
    "a final state is never flipped back",
    movedD === 0 && (await read(settled.id)).status === SmsStatus.FAILED,
  );

  const movedE = await applyPindoReport(prisma, { smsId: `out_sms_${tag}_E`, status: "DELIVRD" }, now);
  ok(
    "a report cannot touch another provider's message",
    movedE === 0 && (await read(swiftQom.id)).status === SmsStatus.SENT,
  );

  const movedUnknown = await applyPindoReport(prisma, { smsId: `out_sms_${tag}_none`, status: "DELIVRD" }, now);
  ok("a report for a message this server never sent changes nothing", movedUnknown === 0);
} finally {
  setEnv(Object.fromEntries(Object.entries(savedEnv).filter(([, value]) => value !== undefined)));
  await prisma.smsProviderSetting.deleteMany({}).catch(() => undefined);
  if (savedSetting) {
    await prisma.smsProviderSetting.create({ data: savedSetting }).catch((error) =>
      console.error("could not restore the setting", error),
    );
  }
  await cleanup().catch((error) => console.error("cleanup failed", error));
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
