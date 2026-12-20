import "server-only";

import { prisma } from "@/lib/db";
import {
  compareBudget,
  currentPeriod,
  FIRST_BUDGET_PERIOD,
  BUDGET_PERIODS_AHEAD,
  monthsElapsed,
  periodActuals,
  periodDates,
  periodFromKey,
  periodKey,
  periodLabel,
  periodSlug,
  summarise,
  type BudgetComparison,
  type FinanceCategory,
  type FinanceSummary,
  type Period,
} from "@/lib/finance";

/**
 * Reads for the System Monitor's finances and budgets. Callers must have
 * cleared `requireSystemMonitor`; nothing here is school-scoped, because these
 * are the company's own figures. Removed entries are left out everywhere.
 */

export type CostRow = {
  id: string;
  name: string;
  amount: number;
  frequency: "ONE_TIME" | "MONTHLY" | "YEARLY";
  category: FinanceCategory;
  startDate: Date;
  endDate: Date | null;
  notes: string | null;
  updatedBy: string;
};

export type RevenueRow = {
  id: string;
  amount: number;
  receivedOn: Date;
  description: string;
  category: FinanceCategory;
  school: { id: string; name: string } | null;
  updatedBy: string;
};

/** A period's budgeted totals, for the Finances page's period table. */
export type BudgetTotals = Map<number, { cost: number; revenue: number }>;

export type FinanceOverview = {
  summary: FinanceSummary;
  costs: CostRow[];
  revenue: RevenueRow[];
  /** By `periodKey`; a period with no lines is absent. */
  budgets: BudgetTotals;
};

async function readEntries() {
  return Promise.all([
    prisma.systemCost.findMany({
      where: { deletedAt: null },
      orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        name: true,
        amount: true,
        frequency: true,
        category: true,
        startDate: true,
        endDate: true,
        notes: true,
        updatedBy: { select: { name: true } },
      },
    }),
    prisma.systemRevenue.findMany({
      where: { deletedAt: null },
      orderBy: [{ receivedOn: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        amount: true,
        receivedOn: true,
        description: true,
        category: true,
        school: { select: { id: true, name: true } },
        updatedBy: { select: { name: true } },
      },
    }),
  ]);
}

async function readBudgetTotals(): Promise<BudgetTotals> {
  const groups = await prisma.systemBudgetLine.groupBy({
    by: ["startYear", "part", "kind"],
    where: { deletedAt: null },
    _sum: { amount: true },
  });

  const totals: BudgetTotals = new Map();
  for (const group of groups) {
    const key = periodKey({ startYear: group.startYear, part: group.part as 1 | 2 | 3 });
    const entry = totals.get(key) ?? { cost: 0, revenue: 0 };
    if (group.kind === "COST") entry.cost += group._sum.amount ?? 0;
    else entry.revenue += group._sum.amount ?? 0;
    totals.set(key, entry);
  }
  return totals;
}

export async function getFinanceOverview(today: Date = new Date()): Promise<FinanceOverview> {
  const [[costs, revenue], budgets] = await Promise.all([readEntries(), readBudgetTotals()]);

  return {
    summary: summarise(costs, revenue, today),
    costs: costs.map((cost) => ({ ...cost, updatedBy: cost.updatedBy.name })),
    revenue: revenue.map((line) => ({ ...line, updatedBy: line.updatedBy.name })),
    budgets,
  };
}

export type BudgetLineRow = {
  id: string;
  category: FinanceCategory;
  description: string | null;
  amount: number;
  school: { id: string; name: string } | null;
  updatedBy: string;
  updatedAt: Date;
};

export type BudgetChangeRow = {
  id: string;
  action: "CREATED" | "UPDATED" | "REMOVED";
  kind: "COST" | "REVENUE";
  category: FinanceCategory;
  description: string | null;
  amount: number;
  school: string | null;
  changedBy: string;
  changedAt: Date;
};

/** The budget an empty one can be copied from, and what copying brings. */
export type BudgetCopySource = {
  slug: string;
  label: string;
  lines: number;
  cost: number;
  revenue: number;
};

/**
 * The nearest earlier period with a budget, before `target`: what "Copy from"
 * offers. Shared by the page and `copyBudgetAction`, which checks it again
 * under its lock so the copy is the one that was confirmed.
 */
export async function findCopySource(
  target: Period,
  client: Pick<typeof prisma, "systemBudgetLine"> = prisma,
): Promise<BudgetCopySource | null> {
  const latest = await client.systemBudgetLine.findFirst({
    where: {
      deletedAt: null,
      OR: [{ startYear: { lt: target.startYear } }, { startYear: target.startYear, part: { lt: target.part } }],
    },
    orderBy: [{ startYear: "desc" }, { part: "desc" }],
    select: { startYear: true, part: true },
  });
  if (!latest) return null;

  const groups = await client.systemBudgetLine.groupBy({
    by: ["kind"],
    where: { deletedAt: null, startYear: latest.startYear, part: latest.part },
    _sum: { amount: true },
    _count: { _all: true },
  });
  const source = { startYear: latest.startYear, part: latest.part as 1 | 2 | 3 };
  const sum = (kind: "COST" | "REVENUE") => groups.find((group) => group.kind === kind)?._sum.amount ?? 0;

  return {
    slug: periodSlug(source),
    label: periodLabel(source.startYear, source.part),
    lines: groups.reduce((total, group) => total + group._count._all, 0),
    cost: sum("COST"),
    revenue: sum("REVENUE"),
  };
}

/** How many of a period's changes the page and its downloads list, newest first. */
export const BUDGET_HISTORY_LIMIT = 200;

export type BudgetView = {
  period: Period;
  label: string;
  slug: string;
  start: Date;
  end: Date;
  /** Where today is: before, in or after the period. */
  timing: "future" | "current" | "past";
  previous: { slug: string; label: string } | null;
  next: { slug: string; label: string } | null;
  /** Months of the current period counted so far (1-4); null when it is not under way. */
  elapsed: number | null;
  /** Offered only while this budget has no lines. */
  copySource: BudgetCopySource | null;
  costs: BudgetComparison<BudgetLineRow>;
  revenue: BudgetComparison<BudgetLineRow>;
  /** Every change to this period's lines, newest first. */
  history: BudgetChangeRow[];
};

/**
 * One period's budget beside its actual figures, category by category. The
 * caller has checked the period can be budgeted (`isBudgetPeriod`).
 */
export async function getBudget(period: Period, today: Date = new Date()): Promise<BudgetView> {
  const where = { startYear: period.startYear, part: period.part };

  const [[costs, revenue], lines, changes] = await Promise.all([
    readEntries(),
    prisma.systemBudgetLine.findMany({
      where: { ...where, deletedAt: null },
      orderBy: [{ amount: "desc" }, { createdAt: "asc" }],
      select: {
        id: true,
        kind: true,
        category: true,
        description: true,
        amount: true,
        updatedAt: true,
        school: { select: { id: true, name: true } },
        updatedBy: { select: { name: true } },
      },
    }),
    prisma.systemBudgetLineChange.findMany({
      where: { line: where },
      orderBy: [{ changedAt: "desc" }, { id: "desc" }],
      take: BUDGET_HISTORY_LIMIT,
      select: {
        id: true,
        action: true,
        category: true,
        description: true,
        amount: true,
        changedAt: true,
        line: { select: { kind: true } },
        school: { select: { name: true } },
        changedBy: { select: { name: true } },
      },
    }),
  ]);

  const actuals = periodActuals(costs, revenue, period, today);
  const elapsed = monthsElapsed(period, today);
  const copySource = lines.length === 0 ? await findCopySource(period) : null;
  const rows = lines.map(({ kind, updatedBy, ...line }) => ({ ...line, kind, updatedBy: updatedBy.name }));

  const key = periodKey(period);
  const nowKey = periodKey(currentPeriod(today));
  const neighbour = (candidate: number) => {
    if (candidate < periodKey(FIRST_BUDGET_PERIOD) || candidate > nowKey + BUDGET_PERIODS_AHEAD) return null;
    const other = periodFromKey(candidate);
    return { slug: periodSlug(other), label: periodLabel(other.startYear, other.part) };
  };
  const { start, end } = periodDates(period);

  return {
    period,
    label: periodLabel(period.startYear, period.part),
    slug: periodSlug(period),
    start,
    end,
    timing: key > nowKey ? "future" : key === nowKey ? "current" : "past",
    previous: neighbour(key - 1),
    next: neighbour(key + 1),
    elapsed,
    copySource,
    // Revenue arrives in lumps (a term's subscriptions at once), so only costs have a pace.
    costs: compareBudget(rows.filter((line) => line.kind === "COST"), actuals.costs, elapsed),
    revenue: compareBudget(rows.filter((line) => line.kind === "REVENUE"), actuals.revenue),
    history: changes.map((change) => ({
      id: change.id,
      action: change.action,
      kind: change.line.kind,
      category: change.category,
      description: change.description,
      amount: change.amount,
      school: change.school?.name ?? null,
      changedBy: change.changedBy.name,
      changedAt: change.changedAt,
    })),
  };
}
