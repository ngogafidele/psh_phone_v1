// Pure: no Prisma, no "@/" imports, so the unit tests load it under plain node.

/**
 * System finances (2026-10-26): Prime Systems Hub's costs and revenue, grouped
 * into the school year's three four-month periods and per school year.
 *
 *   Sep-Dec 2026, Jan-Apr 2027, May-Aug 2027  ->  2026-2027
 *
 * A cost is placed in months by how often it is paid (decided 2026-10-26):
 *   ONE_TIME  the whole amount in the month it was paid (`startDate`)
 *   MONTHLY   the amount in every month from `startDate` to `endDate`
 *   YEARLY    a twelfth of the amount in each of those months (spread, not
 *             lumped in the month paid), so periods compare evenly
 * Revenue counts in the month it was received.
 *
 * Everything is counted to date: up to and including the current month. A
 * recurring cost with no end runs on; anything dated later is counted once
 * its month comes. Sums are kept in twelfths of a franc, so a yearly cost
 * spread over twelve months adds back up to exactly its amount; francs are
 * rounded only for display.
 */

export type Frequency = "ONE_TIME" | "MONTHLY" | "YEARLY";

export type CostLine = { amount: number; frequency: Frequency; startDate: Date; endDate: Date | null };
export type RevenueLine = { amount: number; receivedOn: Date };

/** Months since year 0, by the UTC calendar the dates are stored in. */
export function monthIndex(date: Date) {
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

/**
 * The four-month period a month falls in: Sep-Dec (1), Jan-Apr (2) or May-Aug
 * (3), of the school year starting in September of `startYear`.
 */
export function periodOfMonth(month: number): { startYear: number; part: 1 | 2 | 3 } {
  const year = Math.floor(month / 12);
  const m = month - year * 12;
  if (m >= 8) return { startYear: year, part: 1 };
  if (m <= 3) return { startYear: year - 1, part: 2 };
  return { startYear: year - 1, part: 3 };
}

const PART_MONTHS = { 1: "Sep–Dec", 2: "Jan–Apr", 3: "May–Aug" } as const;

/** "Sep–Dec 2026", "Jan–Apr 2027": the calendar year its months are in. */
export function periodLabel(startYear: number, part: 1 | 2 | 3) {
  return `${PART_MONTHS[part]} ${part === 1 ? startYear : startYear + 1}`;
}

/** "2026-2027", as the app names academic years. */
export function yearLabel(startYear: number) {
  return `${startYear}-${startYear + 1}`;
}

/** A cost's share of each month it counts in, in twelfths of a franc. */
export function costByMonth(cost: CostLine, throughMonth: number): Map<number, number> {
  const months = new Map<number, number>();
  const first = monthIndex(cost.startDate);

  if (cost.frequency === "ONE_TIME") {
    if (first <= throughMonth) months.set(first, cost.amount * 12);
    return months;
  }

  const last = Math.min(cost.endDate ? monthIndex(cost.endDate) : throughMonth, throughMonth);
  // MONTHLY: the whole amount, i.e. 12 twelfths; YEARLY: a twelfth of it.
  const perMonth = cost.frequency === "MONTHLY" ? cost.amount * 12 : cost.amount;
  for (let month = first; month <= last; month += 1) {
    months.set(month, perMonth);
  }
  return months;
}

/** What a recurring cost comes to per month, in francs (one decimal). */
export function monthlyEquivalent(cost: Pick<CostLine, "amount" | "frequency">) {
  if (cost.frequency === "ONE_TIME") return null;
  return cost.frequency === "MONTHLY" ? cost.amount : Math.round((cost.amount / 12) * 10) / 10;
}

export type PeriodFigures = {
  key: number;
  label: string;
  part: 1 | 2 | 3;
  /** Francs, rounded. */
  cost: number;
  revenue: number;
  net: number;
  isCurrent: boolean;
};

export type YearFigures = {
  startYear: number;
  label: string;
  /** Sep-Dec, Jan-Apr, May-Aug, up to the current period. */
  periods: PeriodFigures[];
  cost: number;
  revenue: number;
  net: number;
};

export type FinanceSummary = {
  /** Newest year first. */
  years: YearFigures[];
  cost: number;
  revenue: number;
  net: number;
};

/**
 * Whole francs for each period that add up to the year's own rounding: each
 * is rounded down, and the francs left over go to the periods with the
 * largest remainders. Rounding each period alone would show, for a yearly
 * 100,000 spread over three periods, 33,333 three times beside a year of
 * 100,000.
 */
export function roundAsWhole(twelfths: number[]): number[] {
  return roundToTotal(twelfths, Math.round(twelfths.reduce((sum, value) => sum + value, 0) / 12));
}

/**
 * Whole francs for each share that add up to `total` exactly, by largest
 * remainder. A budget's categories use it so they add up to the period's
 * figure on the Finances page, which is itself rounded within its year.
 */
export function roundToTotal(twelfths: number[], total: number): number[] {
  const exact = twelfths.map((value) => value / 12);
  const floors = exact.map(Math.floor);
  let left = total - floors.reduce((sum, value) => sum + value, 0);
  const byRemainder = exact.map((value, index) => ({ index, remainder: value - floors[index] })).sort((a, b) => b.remainder - a.remainder);
  for (const { index } of byRemainder) {
    if (left <= 0) break;
    floors[index] += 1;
    left -= 1;
  }
  return floors;
}

/**
 * Costs and revenue per four-month period and per school year, from the
 * earliest year with anything in it to the current one. Each year lists its
 * periods up to the current one; a period with nothing shows 0.
 */
export function summarise(costs: CostLine[], revenue: RevenueLine[], today: Date = new Date()): FinanceSummary {
  const through = monthIndex(today);
  const current = periodOfMonth(through);
  const costTwelfths = new Map<number, number>();
  const revenueTwelfths = new Map<number, number>();

  const keyOf = (month: number) => {
    const { startYear, part } = periodOfMonth(month);
    return startYear * 3 + (part - 1);
  };
  const add = (into: Map<number, number>, key: number, value: number) => into.set(key, (into.get(key) ?? 0) + value);

  for (const cost of costs) {
    for (const [month, twelfths] of costByMonth(cost, through)) add(costTwelfths, keyOf(month), twelfths);
  }
  for (const line of revenue) {
    const month = monthIndex(line.receivedOn);
    if (month <= through) add(revenueTwelfths, keyOf(month), line.amount * 12);
  }

  const keys = [...costTwelfths.keys(), ...revenueTwelfths.keys()];
  if (keys.length === 0) return { years: [], cost: 0, revenue: 0, net: 0 };

  const firstYear = Math.floor(Math.min(...keys) / 3);
  const currentKey = current.startYear * 3 + (current.part - 1);
  const years: YearFigures[] = [];
  let allCost = 0;
  let allRevenue = 0;

  for (let startYear = current.startYear; startYear >= firstYear; startYear -= 1) {
    const parts = ([1, 2, 3] as const).filter((part) => startYear * 3 + (part - 1) <= currentKey);
    const keysOfYear = parts.map((part) => startYear * 3 + (part - 1));
    const costs = roundAsWhole(keysOfYear.map((key) => costTwelfths.get(key) ?? 0));
    const revenues = roundAsWhole(keysOfYear.map((key) => revenueTwelfths.get(key) ?? 0));

    // Net from the shown figures, so every row reads as revenue less costs.
    const periods: PeriodFigures[] = parts.map((part, index) => ({
      key: keysOfYear[index],
      label: periodLabel(startYear, part),
      part,
      cost: costs[index],
      revenue: revenues[index],
      net: revenues[index] - costs[index],
      isCurrent: keysOfYear[index] === currentKey,
    }));

    const yearCost = costs.reduce((sum, value) => sum + value, 0);
    const yearRevenue = revenues.reduce((sum, value) => sum + value, 0);
    allCost += yearCost;
    allRevenue += yearRevenue;
    years.push({
      startYear,
      label: yearLabel(startYear),
      periods,
      cost: yearCost,
      revenue: yearRevenue,
      net: yearRevenue - yearCost,
    });
  }

  return { years, cost: allCost, revenue: allRevenue, net: allRevenue - allCost };
}

/** "RWF 150,000", or "−RWF 20,000" for a loss. Whole francs. */
export function formatFrancs(value: number) {
  const rounded = Math.round(value);
  const text = `RWF ${new Intl.NumberFormat("en-GB").format(Math.abs(rounded))}`;
  return rounded < 0 ? `−${text}` : text;
}

/**
 * An amount typed into a form: whole francs, with any commas or spaces as
 * thousands separators ("150,000", "150 000"). Null when it is not one.
 */
export function parseFrancs(text: string): number | null {
  const cleaned = text.trim().replace(/[\s,]/g, "");
  if (!/^\d+$/.test(cleaned)) return null;
  return Number(cleaned);
}

// ---------------------------------------------------------------------------
// Categories and budgets (2026-11-16)
// ---------------------------------------------------------------------------

/** What a cost, payment or budget line is for, in the order they are listed. */
export const FINANCE_CATEGORIES = [
  { value: "HOSTING", label: "Hosting" },
  { value: "SMS", label: "SMS" },
  { value: "SALARIES", label: "Salaries" },
  { value: "MARKETING", label: "Marketing" },
  { value: "TRANSPORT", label: "Transport" },
  { value: "EQUIPMENT", label: "Equipment" },
  { value: "SUBSCRIPTIONS", label: "Subscriptions" },
  { value: "OTHER", label: "Other" },
] as const;

export type FinanceCategory = (typeof FINANCE_CATEGORIES)[number]["value"];

export const FINANCE_CATEGORY_VALUES = FINANCE_CATEGORIES.map((category) => category.value) as [
  FinanceCategory,
  ...FinanceCategory[],
];

export function categoryLabel(category: FinanceCategory) {
  return FINANCE_CATEGORIES.find((candidate) => candidate.value === category)?.label ?? category;
}

export type Period = { startYear: number; part: 1 | 2 | 3 };

/** A period as one number, in order: Sep-Dec 2026 is 2026 * 3, Jan-Apr 2027 one more. */
export function periodKey(period: Period) {
  return period.startYear * 3 + (period.part - 1);
}

export function periodFromKey(key: number): Period {
  const startYear = Math.floor(key / 3);
  return { startYear, part: (key - startYear * 3 + 1) as 1 | 2 | 3 };
}

/** The period today is in, by the UTC calendar the dates are stored in. */
export function currentPeriod(today: Date = new Date()): Period {
  return periodOfMonth(monthIndex(today));
}

/** The first period a budget can be made for: Sep-Dec 2026 (the user's choice). */
export const FIRST_BUDGET_PERIOD: Period = { startYear: 2026, part: 1 };

/** How many periods ahead of the current one a budget can be planned: a school year. */
export const BUDGET_PERIODS_AHEAD = 3;

/** Whether a budget can be made or changed for a period: from Sep-Dec 2026 to a year ahead. */
export function isBudgetPeriod(period: Period, today: Date = new Date()) {
  const key = periodKey(period);
  return key >= periodKey(FIRST_BUDGET_PERIOD) && key <= periodKey(currentPeriod(today)) + BUDGET_PERIODS_AHEAD;
}

const SLUG_PARTS = { 1: "sep-dec", 2: "jan-apr", 3: "may-aug" } as const;

/** "sep-dec-2026", "jan-apr-2027": a period in a URL, named as it reads. */
export function periodSlug(period: Period) {
  return `${SLUG_PARTS[period.part]}-${period.part === 1 ? period.startYear : period.startYear + 1}`;
}

export function periodFromSlug(slug: string): Period | null {
  const match = /^(sep-dec|jan-apr|may-aug)-(\d{4})$/.exec(slug);
  if (!match) return null;
  const part = match[1] === "sep-dec" ? 1 : match[1] === "jan-apr" ? 2 : 3;
  const year = Number(match[2]);
  return { startYear: part === 1 ? year : year - 1, part };
}

/** The period's first and last month, as `monthIndex` numbers them. */
export function periodMonths(period: Period) {
  const first = period.startYear * 12 + 8 + (period.part - 1) * 4;
  return { first, last: first + 3 };
}

/** The period's first and last day, at UTC midnight. */
export function periodDates(period: Period) {
  const { first, last } = periodMonths(period);
  const start = new Date(Date.UTC(Math.floor(first / 12), first % 12, 1));
  const end = new Date(Date.UTC(Math.floor(last / 12), (last % 12) + 1, 0));
  return { start, end };
}

export type CategorisedCost = CostLine & { category: FinanceCategory };
export type CategorisedRevenue = RevenueLine & { category: FinanceCategory };

export type PeriodActuals = {
  /** Whole francs per category, adding up to `cost` and `revenueTotal`. */
  costs: Map<FinanceCategory, number>;
  revenue: Map<FinanceCategory, number>;
  cost: number;
  revenueTotal: number;
};

/**
 * What was actually spent and received in one period, per category, counted
 * to date exactly as `summarise` counts it: a yearly cost is a twelfth in each
 * month, a recurring one runs to the current month, and nothing dated later
 * counts yet. The categories add up to the period's figure on the Finances
 * page (`summarise`), so the two pages never disagree by a franc.
 */
export function periodActuals(
  costs: CategorisedCost[],
  revenue: CategorisedRevenue[],
  period: Period,
  today: Date = new Date(),
): PeriodActuals {
  const through = monthIndex(today);
  const { first, last } = periodMonths(period);
  const inPeriod = (month: number) => month >= first && month <= last && month <= through;

  const costTwelfths = new Map<FinanceCategory, number>();
  const revenueTwelfths = new Map<FinanceCategory, number>();
  const add = (into: Map<FinanceCategory, number>, category: FinanceCategory, value: number) =>
    into.set(category, (into.get(category) ?? 0) + value);

  for (const cost of costs) {
    for (const [month, twelfths] of costByMonth(cost, through)) {
      if (inPeriod(month)) add(costTwelfths, cost.category, twelfths);
    }
  }
  for (const line of revenue) {
    if (inPeriod(monthIndex(line.receivedOn))) add(revenueTwelfths, line.category, line.amount * 12);
  }

  // The period's own figure, as the Finances page shows it.
  const key = periodKey(period);
  const shown = summarise(costs, revenue, today)
    .years.flatMap((year) => year.periods)
    .find((candidate) => candidate.key === key);

  const spread = (twelfths: Map<FinanceCategory, number>, total: number) => {
    const categories = [...twelfths.keys()];
    const francs = roundToTotal(categories.map((category) => twelfths.get(category)!), total);
    return new Map(categories.map((category, index) => [category, francs[index]]));
  };

  const cost = shown?.cost ?? 0;
  const revenueTotal = shown?.revenue ?? 0;
  return { costs: spread(costTwelfths, cost), revenue: spread(revenueTwelfths, revenueTotal), cost, revenueTotal };
}

/** A period has four months. */
export const PERIOD_MONTHS = 4;

/**
 * How many of the current period's months have been counted so far, the
 * current month included (actual figures count a month whole from its first
 * day). Null for a period that is not the current one: a past period is
 * complete and a future one has not begun, so neither has a pace.
 */
export function monthsElapsed(period: Period, today: Date = new Date()): number | null {
  if (periodKey(period) !== periodKey(currentPeriod(today))) return null;
  return monthIndex(today) - periodMonths(period).first + 1;
}

export type Pace = {
  /** What the category comes to by the period's end at the rate so far. */
  projected: number;
  /** Spending faster than the months gone by, but not over budget yet. */
  ahead: boolean;
};

/**
 * Whether spending runs ahead of time (stage 2, 2026-11-16): after `elapsed`
 * of four months, a budget should be used by about that share. Only for a
 * budgeted category in the current period, and only before it is over
 * budget, which is shown as such. Compared in whole francs times months, so
 * there is no rounding: 90,000 of 120,000 in month 3 is on pace, 90,001 ahead.
 */
export function paceOf(budgeted: number, actual: number, elapsed: number | null): Pace | null {
  if (elapsed === null || budgeted <= 0) return null;
  return {
    projected: Math.round((actual * PERIOD_MONTHS) / elapsed),
    ahead: actual <= budgeted && actual * PERIOD_MONTHS > budgeted * elapsed,
  };
}

export type BudgetLineLike = { category: FinanceCategory; amount: number };

export type BudgetRow<L extends BudgetLineLike> = {
  category: FinanceCategory;
  label: string;
  /** Sum of the category's lines; 0 when it has none ("not budgeted"). */
  budgeted: number;
  actual: number;
  /** Budgeted less actual: what is left to spend, or still to come in. Negative once past the budget. */
  remaining: number;
  /** Actual as a whole percentage of budgeted; null when nothing was budgeted. */
  percent: number | null;
  /** In the current period only, for a budgeted category; see `paceOf`. */
  pace: Pace | null;
  lines: L[];
};

export type BudgetComparison<L extends BudgetLineLike> = {
  rows: BudgetRow<L>[];
  budgeted: number;
  actual: number;
  remaining: number;
  percent: number | null;
  pace: Pace | null;
};

const percentOf = (actual: number, budgeted: number) => (budgeted > 0 ? Math.round((actual / budgeted) * 100) : null);

/**
 * A budget's lines of one kind beside what actually happened, category by
 * category, in the categories' own order. A category appears when it has a
 * line or an actual figure, so spending nobody planned for shows too. Pass
 * `elapsed` (`monthsElapsed`) to judge each category's pace; leave it null
 * for a period that is not under way, or for revenue, which comes in lumps.
 */
export function compareBudget<L extends BudgetLineLike>(
  lines: L[],
  actuals: Map<FinanceCategory, number>,
  elapsed: number | null = null,
): BudgetComparison<L> {
  const rows: BudgetRow<L>[] = [];

  for (const { value: category, label } of FINANCE_CATEGORIES) {
    const ofCategory = lines.filter((line) => line.category === category);
    const actual = actuals.get(category) ?? 0;
    if (ofCategory.length === 0 && actual === 0) continue;

    const budgeted = ofCategory.reduce((sum, line) => sum + line.amount, 0);
    rows.push({
      category,
      label,
      budgeted,
      actual,
      remaining: budgeted - actual,
      percent: percentOf(actual, budgeted),
      pace: paceOf(budgeted, actual, elapsed),
      lines: ofCategory,
    });
  }

  const budgeted = rows.reduce((sum, row) => sum + row.budgeted, 0);
  const actual = [...actuals.values()].reduce((sum, value) => sum + value, 0);
  return {
    rows,
    budgeted,
    actual,
    remaining: budgeted - actual,
    percent: percentOf(actual, budgeted),
    pace: paceOf(budgeted, actual, elapsed),
  };
}
