/**
 * Data-layer checks for per-school feature switches (`SchoolFeatureSetting`).
 *
 * Runs against the real database, on two schools and one monitor of its own:
 * no row means on, one row per school and feature (and the index name), the
 * CHECK on the key, RESTRICT on the monitor who switched it, the cascade when a
 * school goes, and the save path the action uses — `featureChanges` followed by
 * upserts — so that only real changes are written, each with who and when, and
 * one school's switches never reach another.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-features.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { Prisma, PrismaClient } from "../lib/generated/prisma/client.ts";
import { SystemRole } from "../lib/generated/prisma/enums.ts";
import { featureChanges } from "../lib/school-features.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-features";
const EMAIL = "zz-verify-features@sms.invalid";
// Mirrors SWITCHABLE_FEATURES; lib/features.ts imports icons, so it is not
// loaded here.
const SWITCHABLE = ["staff", "discipline", "messaging", "permissions", "studies", "timetable", "attendance", "reports"];

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

/** The error's code, plus the violated index or constraint when named. */
async function rejected(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const meta = error.meta as
        | { driverAdapterError?: { cause?: { constraint?: { index?: string } } } }
        | undefined;
      const index = meta?.driverAdapterError?.cause?.constraint?.index;
      return index ? `${error.code} ${index}` : error.code;
    }
    return error instanceof Error ? error.message.split("\n").at(-1)!.slice(0, 120) : "error";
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
  // Schools first: their settings cascade, which frees the monitor (RESTRICT).
  await withRetry(() => prisma.school.deleteMany({ where: { slug: { startsWith: SLUG } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: EMAIL } }));
}

function school(suffix: string) {
  return prisma.school.create({
    data: {
      name: `[verify-features] ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      type: "PRIMARY",
      residency: "DAY",
      location: "Test",
      studentNumberPrefix: `ZZF${suffix.toUpperCase()}`,
    },
  });
}

/** The read `getSwitchedOffFeatures` makes. */
async function switchedOff(schoolId: string) {
  const rows = await prisma.schoolFeatureSetting.findMany({
    where: { schoolId, enabled: false },
    select: { feature: true },
    orderBy: { feature: "asc" },
  });
  return rows.map((row) => row.feature);
}

/** The write `setSchoolFeaturesAction` makes. */
async function save(schoolId: string, changedById: string, off: string[]) {
  const stored = await prisma.schoolFeatureSetting.findMany({
    where: { schoolId },
    select: { feature: true, enabled: true },
  });
  const changes = featureChanges(
    SWITCHABLE,
    new Map(stored.map((row) => [row.feature, row.enabled])),
    off,
  );
  const changedAt = new Date();

  await prisma.$transaction(
    changes.map(({ feature, enabled }) =>
      prisma.schoolFeatureSetting.upsert({
        where: { schoolId_feature: { schoolId, feature } },
        create: { schoolId, feature, enabled, changedById, changedAt },
        update: { enabled, changedById, changedAt },
      }),
    ),
  );

  return changes;
}

await cleanup();

try {
  const a = await school("a");
  const b = await school("b");
  const monitor = await prisma.user.create({
    data: {
      email: EMAIL,
      name: "Verify Features Monitor",
      passwordHash: "x",
      systemRole: SystemRole.SYSTEM_MONITOR,
    },
  });

  // -------------------------------------------------------------------------
  console.log("Defaults");

  ok("a new school has every feature on (no rows)", (await switchedOff(a.id)).length === 0);

  // -------------------------------------------------------------------------
  console.log("Saving");

  const first = await save(a.id, monitor.id, ["messaging", "studies"]);
  ok("switching two off writes exactly two rows", first.length === 2);
  ok(
    "both are read back as off",
    JSON.stringify(await switchedOff(a.id)) === JSON.stringify(["messaging", "studies"]),
  );
  const row = await prisma.schoolFeatureSetting.findUniqueOrThrow({
    where: { schoolId_feature: { schoolId: a.id, feature: "messaging" } },
  });
  ok("the row records who switched it", row.changedById === monitor.id);
  ok("and when", Date.now() - row.changedAt.getTime() < 10 * 60_000);
  ok("another school is untouched", (await switchedOff(b.id)).length === 0);

  const again = await save(a.id, monitor.id, ["messaging", "studies"]);
  ok("saving the same choices writes nothing", again.length === 0);
  const unchanged = await prisma.schoolFeatureSetting.findUniqueOrThrow({
    where: { id: row.id },
  });
  ok("so the audit time is not refreshed", unchanged.changedAt.getTime() === row.changedAt.getTime());

  const back = await save(a.id, monitor.id, ["studies"]);
  ok(
    "switching one back on writes only that one",
    back.length === 1 && back[0]!.feature === "messaging" && back[0]!.enabled,
  );
  ok(
    "it is kept as enabled: true, not deleted",
    (await prisma.schoolFeatureSetting.findUnique({ where: { id: row.id } }))?.enabled === true,
  );
  ok(
    "and only Studies stays off",
    JSON.stringify(await switchedOff(a.id)) === JSON.stringify(["studies"]),
  );

  // -------------------------------------------------------------------------
  console.log("Constraints");

  ok(
    "one row per school and feature",
    (await rejected(() =>
      prisma.schoolFeatureSetting.create({
        data: { schoolId: a.id, feature: "studies", enabled: true, changedById: monitor.id },
      }),
    )) === "P2002 SchoolFeatureSetting_schoolId_feature_key",
  );

  const badKey = await rejected(() =>
    prisma.schoolFeatureSetting.create({
      data: { schoolId: b.id, feature: "Not A Key", enabled: false, changedById: monitor.id },
    }),
  );
  ok("the CHECK refuses a key that is not lower-case letters", badKey !== null, badKey ?? "accepted");

  ok(
    "the monitor who switched it cannot be deleted (RESTRICT)",
    (await rejected(() => prisma.user.delete({ where: { id: monitor.id } }))) !== null,
  );

  await prisma.school.delete({ where: { id: a.id } });
  ok(
    "deleting the school takes its settings with it",
    (await prisma.schoolFeatureSetting.count({ where: { schoolId: a.id } })) === 0,
  );
} finally {
  await cleanup().catch((error) => {
    console.error(`CLEANUP FAILED — schools ${SLUG}-* or ${EMAIL} may remain`, error);
    fail += 1;
  });
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
