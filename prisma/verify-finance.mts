/**
 * Data-layer checks for the system finances (2026-10-26): `SystemCost` and
 * `SystemRevenue`, and the summary the System Monitor's panel shows.
 *
 * Against the real database: amounts must be positive; names and
 * descriptions not blank; a one-time cost has no end and a recurring one ends
 * no earlier than it starts; removal is both-or-neither (who and when); a
 * payment outlives the school it came from (SET NULL); and the overview the
 * page reads leaves removed entries out of every figure, run through the same
 * `summarise` the page uses.
 *
 * Everything it creates, it removes again, on entry as well as exit. Other
 * finance rows in the database are left alone; the summary checks look only
 * at this script's own rows.
 *
 *   node prisma/verify-finance.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { summarise } from "../lib/finance.ts";
import { Prisma, PrismaClient } from "../lib/generated/prisma/client.ts";
import { SchoolType } from "../lib/generated/prisma/enums.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const MONITOR_EMAIL = "zz-verify-finance@verify.test";
const SLUG = "zz-verify-finance";
const TAG = "[verify-finance]";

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
    return error instanceof Error ? error.message.split("\n").at(-1)!.slice(0, 80) : "error";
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
  await withRetry(() => prisma.systemCost.deleteMany({ where: { name: { startsWith: TAG } } }));
  await withRetry(() => prisma.systemRevenue.deleteMany({ where: { description: { startsWith: TAG } } }));
  await withRetry(() => prisma.school.deleteMany({ where: { slug: SLUG } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: MONITOR_EMAIL } }));
}

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

try {
  await cleanup();

  const monitor = await prisma.user.create({
    data: { email: MONITOR_EMAIL, name: "ZZ Verify Monitor", passwordHash: "unusable", systemRole: "SYSTEM_MONITOR" },
  });
  const by = { createdById: monitor.id, updatedById: monitor.id };

  const cost = (data: Partial<Prisma.SystemCostUncheckedCreateInput> = {}) => () =>
    prisma.systemCost.create({
      data: { name: `${TAG} Hosting`, amount: 120_000, frequency: "YEARLY", startDate: day("2025-09-01"), ...by, ...data },
    });
  const revenue = (data: Partial<Prisma.SystemRevenueUncheckedCreateInput> = {}) => () =>
    prisma.systemRevenue.create({
      data: { amount: 300_000, receivedOn: day("2026-09-20"), description: `${TAG} Subscription`, ...by, ...data },
    });

  // -------------------------------------------------------------------------
  console.log("Costs");

  const hosting = await cost()();
  ok("a yearly cost with no end is accepted", hosting.endDate === null);
  ok("a cost of 0 is refused", (await rejected(cost({ amount: 0 }))) !== null);
  ok("a negative cost is refused", (await rejected(cost({ amount: -5 }))) !== null);
  ok("a blank name is refused", (await rejected(cost({ name: "   " }))) !== null);
  ok(
    "a one-time cost with an end date is refused",
    (await rejected(cost({ frequency: "ONE_TIME", endDate: day("2026-01-01") }))) !== null,
  );
  ok(
    "a recurring cost ending before it starts is refused",
    (await rejected(cost({ frequency: "MONTHLY", startDate: day("2026-05-01"), endDate: day("2026-04-30") }))) !== null,
  );
  const domain = await cost({ name: `${TAG} Domain`, frequency: "ONE_TIME", amount: 50_000, startDate: day("2026-10-02") })();
  ok("a one-time cost without an end is accepted", domain.frequency === "ONE_TIME");

  // -------------------------------------------------------------------------
  console.log("\nRevenue");

  const school = await prisma.school.create({
    data: {
      name: `${TAG} School`,
      slug: SLUG,
      type: SchoolType.PRIMARY,
      residency: "DAY",
      location: "Test",
      studentNumberPrefix: "ZZF",
    },
  });
  const fromSchool = await revenue({ schoolId: school.id })();
  await revenue({ amount: 200_000, receivedOn: day("2027-01-15") })();
  ok("a payment from a school is accepted", fromSchool.schoolId === school.id);
  ok("a payment of 0 is refused", (await rejected(revenue({ amount: 0 }))) !== null);
  ok("a blank description is refused", (await rejected(revenue({ description: " " }))) !== null);
  ok("a payment from a school that does not exist is refused", (await rejected(revenue({ schoolId: "no-such-school" }))) !== null);

  // -------------------------------------------------------------------------
  console.log("\nRemoving, and what the page sums");

  ok(
    "removed needs both who and when",
    (await rejected(() => prisma.systemCost.update({ where: { id: domain.id }, data: { deletedAt: new Date() } }))) !== null,
  );

  const read = async () => {
    const [costs, payments] = await Promise.all([
      prisma.systemCost.findMany({ where: { deletedAt: null, name: { startsWith: TAG } } }),
      prisma.systemRevenue.findMany({ where: { deletedAt: null, description: { startsWith: TAG } } }),
    ]);
    return summarise(costs, payments, day("2027-02-10"));
  };

  const before = await read();
  const current = before.years.find((year) => year.label === "2026-2027")!;
  // Sep 2026 - Feb 2027: six months of the yearly 120,000 spread (60,000) + the 50,000 domain.
  ok("the year to date sums the spread yearly cost and the one-time one", current.cost === 110_000, String(current.cost));
  ok("…and both payments", current.revenue === 500_000, String(current.revenue));

  await prisma.systemCost.update({ where: { id: domain.id }, data: { deletedAt: new Date(), deletedById: monitor.id } });
  const after = (await read()).years.find((year) => year.label === "2026-2027")!;
  ok("a removed cost leaves the figures", after.cost === 60_000, String(after.cost));
  ok("…but is kept, with who removed it", (await prisma.systemCost.findUniqueOrThrow({ where: { id: domain.id } })).deletedById === monitor.id);

  await prisma.school.delete({ where: { id: school.id } });
  const kept = await prisma.systemRevenue.findUnique({ where: { id: fromSchool.id } });
  ok("a payment outlives the school it came from (SET NULL)", kept !== null && kept.schoolId === null);

  console.log("\nCleaning up");
  await cleanup();
  ok(
    "verification data removed",
    (await prisma.systemCost.count({ where: { name: { startsWith: TAG } } })) === 0 &&
      (await prisma.systemRevenue.count({ where: { description: { startsWith: TAG } } })) === 0,
  );
} catch (error) {
  console.error(error);
  fail += 1;
  await cleanup().catch(() => undefined);
}

console.log(`\n${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
