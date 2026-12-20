/**
 * Data-layer checks for budgets (2026-11-16): `SystemBudgetLine`, its history
 * `SystemBudgetLineChange`, and the category on costs and payments.
 *
 * Against the real database: a cost or payment made without a category is
 * OTHER; a line's period, amount, details, school (revenue only) and removal
 * are held by CHECKs; a line is written with its first history row in one
 * statement, as `createBudgetLineAction` does; the history cannot be orphaned
 * (Restrict); a line and its history outlive the school they name (SET NULL);
 * and the comparison the page shows, run through the same `periodActuals` and
 * `compareBudget`, leaves removed lines out.
 *
 * Its lines are in a far period (2099) so they never meet real budgets.
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-budget.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { compareBudget, periodActuals } from "../lib/finance.ts";
import { Prisma, PrismaClient } from "../lib/generated/prisma/client.ts";
import { SchoolType } from "../lib/generated/prisma/enums.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const MONITOR_EMAIL = "zz-verify-budget@verify.test";
const SLUG = "zz-verify-budget";
const TAG = "[verify-budget]";
const YEAR = 2099;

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
  const mine = { createdBy: { email: MONITOR_EMAIL } };
  // History first: it is Restrict to its line.
  await withRetry(() => prisma.systemBudgetLineChange.deleteMany({ where: { changedBy: { email: MONITOR_EMAIL } } }));
  await withRetry(() => prisma.systemBudgetLine.deleteMany({ where: mine }));
  await withRetry(() => prisma.systemCost.deleteMany({ where: mine }));
  await withRetry(() => prisma.systemRevenue.deleteMany({ where: mine }));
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
  const school = await prisma.school.create({
    data: {
      name: `${TAG} School`,
      slug: SLUG,
      type: SchoolType.PRIMARY,
      residency: "DAY",
      location: "Test",
      studentNumberPrefix: "ZZB",
    },
  });

  // -------------------------------------------------------------------------
  console.log("Categories on costs and payments");

  const plain = await prisma.systemCost.create({
    data: { name: `${TAG} Old cost`, amount: 1_000, frequency: "ONE_TIME", startDate: day(`${YEAR}-09-05`), ...by },
  });
  ok("a cost made without a category is Other", plain.category === "OTHER");
  const payment = await prisma.systemRevenue.create({
    data: { amount: 1_000, receivedOn: day(`${YEAR}-09-05`), description: `${TAG} Old payment`, ...by },
  });
  ok("a payment made without a category is Other", payment.category === "OTHER");

  // -------------------------------------------------------------------------
  console.log("\nBudget lines");

  const values = { category: "HOSTING" as const, description: `${TAG} VPS`, amount: 60_000, schoolId: null };
  // As createBudgetLineAction writes it: the line and its history in one statement.
  const hosting = await prisma.systemBudgetLine.create({
    data: {
      ...values,
      startYear: YEAR,
      part: 1,
      kind: "COST",
      ...by,
      changes: { create: { ...values, action: "CREATED", changedById: monitor.id } },
    },
    include: { changes: true },
  });
  ok("a line is written with its first history row", hosting.changes.length === 1 && hosting.changes[0].action === "CREATED");

  const line = (data: Partial<Prisma.SystemBudgetLineUncheckedCreateInput> = {}) => () =>
    prisma.systemBudgetLine.create({
      data: { startYear: YEAR, part: 1, kind: "COST", category: "SMS", amount: 10_000, ...by, ...data },
    });

  ok("a part outside 1–3 is refused", (await rejected(line({ part: 4 }))) !== null);
  ok("a part of 0 is refused", (await rejected(line({ part: 0 }))) !== null);
  ok("a year outside 2000–2100 is refused", (await rejected(line({ startYear: 2101 }))) !== null);
  ok("an amount of 0 is refused", (await rejected(line({ amount: 0 }))) !== null);
  ok("blank details are refused", (await rejected(line({ description: "  " }))) !== null);
  ok("details over 80 characters are refused", (await rejected(line({ description: "x".repeat(81) }))) !== null);
  ok("a planned cost naming a school is refused", (await rejected(line({ schoolId: school.id }))) !== null);
  const expected = await line({ kind: "REVENUE", category: "SUBSCRIPTIONS", amount: 500_000, schoolId: school.id })();
  ok("expected revenue may name a school", expected.schoolId === school.id);
  const sms = await line()();
  ok("details are optional", sms.description === null);
  ok(
    "removed needs both who and when",
    (await rejected(() => prisma.systemBudgetLine.update({ where: { id: sms.id }, data: { deletedAt: new Date() } }))) !== null,
  );
  ok(
    "history cannot be orphaned (Restrict)",
    (await rejected(() => prisma.systemBudgetLine.delete({ where: { id: hosting.id } }))) !== null,
  );
  ok(
    "a history row's amount must be positive",
    (await rejected(() =>
      prisma.systemBudgetLineChange.create({
        data: { lineId: sms.id, action: "UPDATED", category: "SMS", amount: 0, changedById: monitor.id },
      }),
    )) !== null,
  );

  // -------------------------------------------------------------------------
  console.log("\nThe comparison the page shows");

  await prisma.systemCost.create({
    data: { name: `${TAG} SMS`, amount: 4_000, frequency: "MONTHLY", category: "SMS", startDate: day(`${YEAR}-09-01`), ...by },
  });
  await prisma.systemRevenue.create({
    data: { amount: 200_000, receivedOn: day(`${YEAR}-10-10`), description: `${TAG} Subs`, category: "SUBSCRIPTIONS", ...by },
  });

  const compare = async () => {
    const [costs, payments, lines] = await Promise.all([
      prisma.systemCost.findMany({ where: { deletedAt: null, createdById: monitor.id } }),
      prisma.systemRevenue.findMany({ where: { deletedAt: null, createdById: monitor.id } }),
      prisma.systemBudgetLine.findMany({ where: { startYear: YEAR, part: 1, deletedAt: null, createdById: monitor.id } }),
    ]);
    const actuals = periodActuals(costs, payments, { startYear: YEAR, part: 1 }, day(`${YEAR}-11-20`));
    return {
      costs: compareBudget(lines.filter((l) => l.kind === "COST"), actuals.costs),
      revenue: compareBudget(lines.filter((l) => l.kind === "REVENUE"), actuals.revenue),
    };
  };

  const before = await compare();
  const smsRow = before.costs.rows.find((row) => row.category === "SMS");
  // Sep-Nov of 4,000 a month, against the 10,000 line.
  ok("spending is compared by category", smsRow?.budgeted === 10_000 && smsRow.actual === 12_000, JSON.stringify(smsRow && [smsRow.budgeted, smsRow.actual]));
  const other = before.costs.rows.find((row) => row.category === "OTHER");
  ok("spending with no budget line shows as not budgeted", other?.budgeted === 0 && other.actual === 1_000);
  ok("costs budgeted in total", before.costs.budgeted === 70_000, String(before.costs.budgeted));
  const subs = before.revenue.rows.find((row) => row.category === "SUBSCRIPTIONS");
  ok("revenue is compared by category", subs?.budgeted === 500_000 && subs.actual === 200_000);

  // As removeBudgetLineAction does it.
  await prisma.$transaction(async (tx) => {
    await tx.systemBudgetLine.updateMany({
      where: { id: hosting.id, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: monitor.id },
    });
    await tx.systemBudgetLineChange.create({
      data: { ...values, lineId: hosting.id, action: "REMOVED", changedById: monitor.id },
    });
  }, TRANSACTION_OPTIONS);
  const after = await compare();
  ok("a removed line leaves the budget", after.costs.budgeted === 10_000, String(after.costs.budgeted));
  const history = await prisma.systemBudgetLineChange.findMany({ where: { lineId: hosting.id }, orderBy: { changedAt: "asc" } });
  ok("…and its history keeps it", history.map((change) => change.action).join(",") === "CREATED,REMOVED");

  // -------------------------------------------------------------------------
  console.log("\nCopying a budget (stage 2)");

  // As copyBudgetAction does it: lock the target period, copy only into an
  // empty budget, each line with its CREATED history row.
  const copyInto = (part: 2 | 3) =>
    prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${881_116}::int, ${YEAR * 3 + part - 1}::int)`;
      const existing = await tx.systemBudgetLine.count({ where: { deletedAt: null, startYear: YEAR, part } });
      if (existing > 0) return 0;
      const source = await tx.systemBudgetLine.findMany({
        where: { deletedAt: null, startYear: YEAR, part: 1, createdById: monitor.id },
        select: { kind: true, category: true, description: true, amount: true, schoolId: true },
      });
      const created = await tx.systemBudgetLine.createManyAndReturn({
        data: source.map((copied) => ({ ...copied, startYear: YEAR, part, ...by })),
        select: { id: true, category: true, description: true, amount: true, schoolId: true },
      });
      await tx.systemBudgetLineChange.createMany({
        data: created.map(({ id, ...copied }) => ({ ...copied, lineId: id, action: "CREATED" as const, changedById: monitor.id })),
      });
      return created.length;
    }, TRANSACTION_OPTIONS);

  const standing = await prisma.systemBudgetLine.count({ where: { deletedAt: null, startYear: YEAR, part: 1 } });
  const [first, second] = await Promise.all([copyInto(2), copyInto(2)]);
  ok("two copies at once: one copies, the other finds the budget taken", [first, second].sort().join(",") === `0,${standing}`, `${first},${second}`);
  const copied = await prisma.systemBudgetLine.findMany({
    where: { startYear: YEAR, part: 2 },
    include: { changes: true },
  });
  ok("only the lines still standing are copied, once", copied.length === standing, `${copied.length} of ${standing}`);
  ok("each copied line has its own history row", copied.every((line) => line.changes.length === 1 && line.changes[0].action === "CREATED"));
  ok("the source keeps its lines", (await prisma.systemBudgetLine.count({ where: { deletedAt: null, startYear: YEAR, part: 1 } })) === standing);

  // -------------------------------------------------------------------------
  console.log("\nA school that goes");

  await prisma.systemBudgetLineChange.create({
    data: { lineId: expected.id, action: "CREATED", category: "SUBSCRIPTIONS", amount: 500_000, schoolId: school.id, changedById: monitor.id },
  });
  await prisma.school.delete({ where: { id: school.id } });
  const kept = await prisma.systemBudgetLine.findUnique({ where: { id: expected.id }, include: { changes: true } });
  ok("a line outlives the school it named (SET NULL)", kept !== null && kept.schoolId === null);
  ok("…and so does its history", kept?.changes.length === 1 && kept.changes[0].schoolId === null);

  console.log("\nCleaning up");
  await cleanup();
  ok(
    "verification data removed",
    (await prisma.systemBudgetLine.count({ where: { startYear: YEAR } })) === 0 &&
      (await prisma.user.count({ where: { email: MONITOR_EMAIL } })) === 0,
  );
} catch (error) {
  console.error(error);
  fail += 1;
  await cleanup().catch(() => undefined);
}

console.log(`\n${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
