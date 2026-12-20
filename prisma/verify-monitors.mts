/**
 * Data-layer checks for System Monitors managing System Monitors.
 *
 * Server Actions cannot be driven from a shell, so this replays the two
 * transactions `app/system/account-actions.ts` relies on against the real database:
 *
 *   - deactivating: every monitor row is locked, the caller is re-checked,
 *     and only then the target is switched off. Two monitors switching each
 *     other off at the same moment must leave one of them on.
 *   - promoting: an account's school memberships end and its role changes in
 *     one transaction, and a sole administrator is refused.
 *
 * Its own accounts and school, removed again on entry and exit.
 *
 *   node prisma/verify-monitors.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { SchoolRole, SystemRole } from "../lib/generated/prisma/enums.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const MARK = "zz-verify-monitors";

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
  await withRetry(() => prisma.school.deleteMany({ where: { slug: { startsWith: MARK } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: { startsWith: MARK } } }));
}

const user = (suffix: string, systemRole: SystemRole = SystemRole.SYSTEM_MONITOR) =>
  prisma.user.create({
    data: { email: `${MARK}-${suffix}@sms.invalid`, name: `Verify ${suffix}`, passwordHash: "x", systemRole },
  });

/** The body of `setMonitorActiveAction`, as one caller runs it. */
async function deactivate(callerId: string, targetId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE "systemRole" = 'SYSTEM_MONITOR' ORDER BY id FOR UPDATE`;
    const caller = await tx.user.findUnique({ where: { id: callerId }, select: { isActive: true } });
    if (!caller?.isActive) return "refused";
    await tx.user.update({ where: { id: targetId }, data: { isActive: false } });
    return "done";
  }, TRANSACTION_OPTIONS);
}

await cleanup();

try {
  console.log("Deactivating");

  const a = await user("a");
  const b = await user("b");

  const [first, second] = await Promise.all([deactivate(a.id, b.id), deactivate(b.id, a.id)]);
  const left = await prisma.user.count({ where: { id: { in: [a.id, b.id] }, isActive: true } });

  ok("two monitors switching each other off at once: one wins, one is refused", [first, second].sort().join(",") === "done,refused", `${first}, ${second}`);
  ok("and one of them is still active", left === 1, `${left} active`);

  console.log("Promoting");

  const school = await prisma.school.create({
    data: { name: "[verify-monitors]", slug: `${MARK}-school`, type: "PRIMARY", residency: "DAY", location: "Test", studentNumberPrefix: "ZZM" },
  });
  const admin = await user("admin", SystemRole.USER);
  const staff = await user("staff", SystemRole.USER);
  await prisma.schoolMembership.createMany({
    data: [
      { userId: admin.id, schoolId: school.id, role: SchoolRole.SCHOOL_ADMIN },
      { userId: staff.id, schoolId: school.id, role: SchoolRole.STAFF },
    ],
  });

  /** The guard in `addMonitorAction`: would this leave a school without an admin? */
  const stranded = async (userId: string) => {
    const adminOf = await prisma.schoolMembership.findMany({
      where: { userId, isActive: true, role: SchoolRole.SCHOOL_ADMIN },
      select: { schoolId: true },
    });
    const counts = await Promise.all(
      adminOf.map((m) =>
        prisma.schoolMembership.count({
          where: { schoolId: m.schoolId, role: SchoolRole.SCHOOL_ADMIN, isActive: true, userId: { not: userId }, user: { isActive: true } },
        }),
      ),
    );
    return counts.filter((n) => n === 0).length;
  };

  ok("the school's only administrator would leave it stranded", (await stranded(admin.id)) === 1);
  ok("a staff member would not", (await stranded(staff.id)) === 0);

  await prisma.$transaction(async (tx) => {
    await tx.schoolMembership.updateMany({ where: { userId: staff.id, isActive: true }, data: { isActive: false } });
    await tx.user.update({ where: { id: staff.id }, data: { systemRole: SystemRole.SYSTEM_MONITOR } });
  }, TRANSACTION_OPTIONS);

  const promoted = await prisma.user.findUniqueOrThrow({
    where: { id: staff.id },
    select: { systemRole: true, passwordHash: true, memberships: { select: { isActive: true } } },
  });
  ok("a promoted account becomes a System Monitor", promoted.systemRole === SystemRole.SYSTEM_MONITOR);
  ok("its memberships end, kept rather than deleted", promoted.memberships.length === 1 && !promoted.memberships[0]!.isActive);
  ok("its password is untouched", promoted.passwordHash === "x");
} finally {
  await cleanup().catch((error) => {
    console.error(`CLEANUP FAILED — ${MARK}-* rows may remain`, error);
    fail += 1;
  });
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
