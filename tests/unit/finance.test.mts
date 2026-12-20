import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  compareBudget,
  costByMonth,
  formatFrancs,
  isBudgetPeriod,
  monthIndex,
  monthlyEquivalent,
  monthsElapsed,
  paceOf,
  parseFrancs,
  periodActuals,
  periodDates,
  periodFromSlug,
  periodLabel,
  periodOfMonth,
  periodSlug,
  roundAsWhole,
  roundToTotal,
  summarise,
  yearLabel,
  type CategorisedCost,
  type CategorisedRevenue,
  type CostLine,
} from "../../lib/finance.ts";
import { budgetLineSchema, costSchema, revenueSchema, updateBudgetLineSchema } from "../../lib/schemas/finance.ts";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const month = (iso: string) => monthIndex(day(`${iso}-01`));

describe("four-month periods of the school year", () => {
  test("Sep–Dec, Jan–Apr and May–Aug belong to the year starting in September", () => {
    assert.deepEqual(periodOfMonth(month("2026-09")), { startYear: 2026, part: 1 });
    assert.deepEqual(periodOfMonth(month("2026-12")), { startYear: 2026, part: 1 });
    assert.deepEqual(periodOfMonth(month("2027-01")), { startYear: 2026, part: 2 });
    assert.deepEqual(periodOfMonth(month("2027-04")), { startYear: 2026, part: 2 });
    assert.deepEqual(periodOfMonth(month("2027-05")), { startYear: 2026, part: 3 });
    assert.deepEqual(periodOfMonth(month("2027-08")), { startYear: 2026, part: 3 });
  });

  test("are named by their months and calendar year, and the year as the app names it", () => {
    assert.equal(periodLabel(2026, 1), "Sep–Dec 2026");
    assert.equal(periodLabel(2026, 2), "Jan–Apr 2027");
    assert.equal(periodLabel(2026, 3), "May–Aug 2027");
    assert.equal(yearLabel(2026), "2026-2027");
  });
});

describe("costByMonth", () => {
  const through = month("2027-08");
  const cost = (frequency: CostLine["frequency"], start: string, end: string | null = null, amount = 120_000) => ({
    amount,
    frequency,
    startDate: day(start),
    endDate: end ? day(end) : null,
  });
  const francs = (months: Map<number, number>) => [...months.values()].reduce((sum, v) => sum + v, 0) / 12;

  test("a one-time cost counts once, in the month paid", () => {
    const months = costByMonth(cost("ONE_TIME", "2026-10-15"), through);
    assert.deepEqual([...months.keys()], [month("2026-10")]);
    assert.equal(francs(months), 120_000);
  });

  test("a monthly cost counts in every month from start to end", () => {
    const months = costByMonth(cost("MONTHLY", "2026-09-01", "2026-12-31", 10_000), through);
    assert.equal(months.size, 4);
    assert.equal(francs(months), 40_000);
  });

  test("a yearly cost is spread, a twelfth each month, and adds back up exactly", () => {
    const months = costByMonth(cost("YEARLY", "2026-09-01", "2027-08-31", 100_000), through);
    assert.equal(months.size, 12);
    assert.equal(francs(months), 100_000);
  });

  test("a recurring cost with no end runs to the current month, not beyond", () => {
    const months = costByMonth(cost("MONTHLY", "2026-11-01", null, 5_000), month("2027-02"));
    assert.equal(months.size, 4);
    assert.equal(Math.max(...months.keys()), month("2027-02"));
  });

  test("anything dated after the current month is not counted yet", () => {
    assert.equal(costByMonth(cost("ONE_TIME", "2027-03-01"), month("2027-02")).size, 0);
    assert.equal(costByMonth(cost("MONTHLY", "2027-03-01"), month("2027-02")).size, 0);
  });
});

describe("summarise", () => {
  const today = day("2027-02-10");

  test("groups costs and revenue into periods and years, newest year first", () => {
    const summary = summarise(
      [
        { amount: 120_000, frequency: "YEARLY", startDate: day("2025-09-01"), endDate: null },
        { amount: 50_000, frequency: "ONE_TIME", startDate: day("2026-10-02"), endDate: null },
      ],
      [
        { amount: 300_000, receivedOn: day("2026-09-20") },
        { amount: 200_000, receivedOn: day("2027-01-15") },
        { amount: 90_000, receivedOn: day("2026-03-01") },
      ],
      today,
    );

    assert.deepEqual(summary.years.map((year) => year.label), ["2026-2027", "2025-2026"]);

    const [current, previous] = summary.years;
    // The current year lists periods up to now only.
    assert.deepEqual(current.periods.map((period) => period.label), ["Sep–Dec 2026", "Jan–Apr 2027"]);
    assert.equal(current.periods[1].isCurrent, true);

    // Sep–Dec 2026: 4 months of 10,000 (the yearly cost spread) + 50,000 one-time.
    assert.deepEqual(
      { cost: current.periods[0].cost, revenue: current.periods[0].revenue, net: current.periods[0].net },
      { cost: 90_000, revenue: 300_000, net: 210_000 },
    );
    // Jan–Apr 2027, to date: January and February only.
    assert.equal(current.periods[1].cost, 20_000);
    assert.equal(current.periods[1].revenue, 200_000);

    // The whole of 2025-2026: twelve months of the yearly cost, one payment.
    assert.equal(previous.periods.length, 3);
    assert.equal(previous.cost, 120_000);
    assert.equal(previous.revenue, 90_000);
    assert.equal(previous.net, -30_000);

    assert.equal(summary.cost, 120_000 + 50_000 + 60_000);
    assert.equal(summary.revenue, 590_000);
  });

  test("a year's periods add up to the year", () => {
    const summary = summarise(
      [{ amount: 100_000, frequency: "YEARLY", startDate: day("2025-09-01"), endDate: day("2026-08-31") }],
      [],
      today,
    );
    const year = summary.years.find((entry) => entry.label === "2025-2026")!;
    assert.equal(year.cost, 100_000);
    assert.equal(year.periods.reduce((sum, period) => sum + period.cost, 0), 100_000);
  });

  test("rounded periods still add up to their year", () => {
    assert.deepEqual(roundAsWhole([400_000, 400_000, 400_000]), [33_334, 33_333, 33_333]);
    assert.deepEqual(roundAsWhole([12, 24, 0]), [1, 2, 0]);
  });

  test("nothing recorded is no years", () => {
    assert.deepEqual(summarise([], [], today), { years: [], cost: 0, revenue: 0, net: 0 });
  });
});

describe("money in forms and on the page", () => {
  test("whole francs, with commas or spaces as separators", () => {
    assert.equal(parseFrancs("150,000"), 150_000);
    assert.equal(parseFrancs(" 150 000 "), 150_000);
    assert.equal(parseFrancs("1500.50"), null);
    assert.equal(parseFrancs("-5"), null);
  });

  test("shown as RWF, a loss with a minus", () => {
    assert.equal(formatFrancs(150000), "RWF 150,000");
    assert.equal(formatFrancs(-20000), "−RWF 20,000");
  });

  test("a yearly cost's monthly share", () => {
    assert.equal(monthlyEquivalent({ amount: 120_000, frequency: "YEARLY" }), 10_000);
    assert.equal(monthlyEquivalent({ amount: 5_000, frequency: "MONTHLY" }), 5_000);
    assert.equal(monthlyEquivalent({ amount: 5_000, frequency: "ONE_TIME" }), null);
  });
});

describe("cost and revenue forms", () => {
  const cost = { name: "Hosting", amount: "150,000", frequency: "MONTHLY", category: "HOSTING", startDate: "2026-09-01", endDate: "" };
  const errorsFor = (input: unknown, field: string) => {
    const result = costSchema.safeParse(input);
    return result.success ? [] : ((result.error.flatten().fieldErrors as Record<string, string[]>)[field] ?? []);
  };

  test("an amount becomes whole francs; a blank end date is none", () => {
    const data = costSchema.parse(cost);
    assert.equal(data.amount, 150_000);
    assert.equal(data.endDate, undefined);
  });

  test("a one-time cost has no end date, and nothing ends before it starts", () => {
    assert.deepEqual(errorsFor({ ...cost, frequency: "ONE_TIME", endDate: "2026-12-31" }, "endDate"), [
      "A one-time cost has no end date.",
    ]);
    assert.deepEqual(errorsFor({ ...cost, endDate: "2026-08-31" }, "endDate"), ["It cannot end before it starts."]);
  });

  test("the amount must be whole, positive francs", () => {
    assert.deepEqual(errorsFor({ ...cost, amount: "" }, "amount"), ["Enter the amount in francs."]);
    assert.deepEqual(errorsFor({ ...cost, amount: "12.5" }, "amount"), ["Use whole francs, e.g. 150,000."]);
    assert.deepEqual(errorsFor({ ...cost, amount: "0" }, "amount"), ["The amount must be at least RWF 1."]);
  });

  test("revenue needs an amount, a date and what it was for; the school is optional", () => {
    const data = revenueSchema.parse({
      amount: "300000",
      receivedOn: "2026-09-20",
      description: "Subscription",
      category: "SUBSCRIPTIONS",
      schoolId: "",
    });
    assert.equal(data.schoolId, undefined);
    assert.ok(!revenueSchema.safeParse({ amount: "300000", receivedOn: "", description: "Subscription", category: "OTHER" }).success);
  });

  test("a cost and a payment must say what they are for", () => {
    assert.deepEqual(errorsFor({ ...cost, category: undefined }, "category"), ["Choose what it is for."]);
    assert.deepEqual(errorsFor({ ...cost, category: "" }, "category"), ["Choose what it is for."]);
    assert.ok(!revenueSchema.safeParse({ amount: "300000", receivedOn: "2026-09-20", description: "Subscription" }).success);
  });
});

describe("budget periods", () => {
  test("are named in URLs as they read, and back", () => {
    assert.equal(periodSlug({ startYear: 2026, part: 1 }), "sep-dec-2026");
    assert.equal(periodSlug({ startYear: 2026, part: 2 }), "jan-apr-2027");
    assert.equal(periodSlug({ startYear: 2026, part: 3 }), "may-aug-2027");
    assert.deepEqual(periodFromSlug("jan-apr-2027"), { startYear: 2026, part: 2 });
    assert.deepEqual(periodFromSlug("sep-dec-2026"), { startYear: 2026, part: 1 });
    assert.equal(periodFromSlug("dec-sep-2026"), null);
    assert.equal(periodFromSlug("sep-dec-26"), null);
  });

  test("run from the first of their first month to the last of their last", () => {
    const { start, end } = periodDates({ startYear: 2026, part: 2 });
    assert.equal(start.toISOString(), "2027-01-01T00:00:00.000Z");
    assert.equal(end.toISOString(), "2027-04-30T00:00:00.000Z");
    assert.equal(periodDates({ startYear: 2026, part: 1 }).end.toISOString(), "2026-12-31T00:00:00.000Z");
  });

  test("can be budgeted from Sep–Dec 2026 to a year ahead", () => {
    const today = day("2026-11-16");
    assert.ok(isBudgetPeriod({ startYear: 2026, part: 1 }, today));
    assert.ok(isBudgetPeriod({ startYear: 2027, part: 1 }, today), "a year ahead");
    assert.ok(!isBudgetPeriod({ startYear: 2027, part: 2 }, today), "more than a year ahead");
    assert.ok(!isBudgetPeriod({ startYear: 2025, part: 3 }, today), "before the first budget");
    assert.ok(isBudgetPeriod({ startYear: 2026, part: 1 }, day("2030-01-10")), "a past period stays open");
  });
});

describe("actual figures of a period, by category", () => {
  const costs: CategorisedCost[] = [
    { amount: 120_000, frequency: "YEARLY", startDate: day("2026-09-01"), endDate: null, category: "HOSTING" },
    { amount: 30_000, frequency: "MONTHLY", startDate: day("2026-09-15"), endDate: null, category: "SMS" },
    { amount: 50_000, frequency: "ONE_TIME", startDate: day("2026-10-02"), endDate: null, category: "EQUIPMENT" },
    { amount: 9_000, frequency: "ONE_TIME", startDate: day("2027-01-05"), endDate: null, category: "EQUIPMENT" },
  ];
  const revenue: CategorisedRevenue[] = [
    { amount: 300_000, receivedOn: day("2026-09-20"), category: "SUBSCRIPTIONS" },
    { amount: 5_000, receivedOn: day("2026-12-20"), category: "OTHER" },
  ];

  test("count to date, in the period only, like the Finances page", () => {
    const actuals = periodActuals(costs, revenue, { startYear: 2026, part: 1 }, day("2026-11-16"));
    // Sep-Nov: three twelfths of hosting, three months of SMS, the October equipment.
    assert.equal(actuals.costs.get("HOSTING"), 30_000);
    assert.equal(actuals.costs.get("SMS"), 90_000);
    assert.equal(actuals.costs.get("EQUIPMENT"), 50_000);
    assert.equal(actuals.cost, 170_000);
    assert.equal(actuals.revenue.get("SUBSCRIPTIONS"), 300_000);
    assert.equal(actuals.revenue.has("OTHER"), false, "December has not come");
    const shown = summarise(costs, revenue, day("2026-11-16")).years[0].periods[0];
    assert.equal(actuals.cost, shown.cost);
    assert.equal(actuals.revenueTotal, shown.revenue);
  });

  test("a period that has not started has none", () => {
    const actuals = periodActuals(costs, revenue, { startYear: 2026, part: 2 }, day("2026-11-16"));
    assert.equal(actuals.cost, 0);
    assert.equal(actuals.costs.size, 0);
  });

  test("categories add up to the period's figure even when it is rounded", () => {
    const odd: CategorisedCost[] = [
      { amount: 100_001, frequency: "YEARLY", startDate: day("2026-09-01"), endDate: null, category: "HOSTING" },
      { amount: 100_001, frequency: "YEARLY", startDate: day("2026-09-01"), endDate: null, category: "SALARIES" },
      { amount: 100_001, frequency: "YEARLY", startDate: day("2026-09-01"), endDate: null, category: "MARKETING" },
    ];
    for (const part of [1, 2, 3] as const) {
      const actuals = periodActuals(odd, [], { startYear: 2026, part }, day("2027-08-10"));
      const sum = [...actuals.costs.values()].reduce((total, value) => total + value, 0);
      const shown = summarise(odd, [], day("2027-08-10")).years[0].periods[part - 1];
      assert.equal(sum, actuals.cost);
      assert.equal(actuals.cost, shown.cost);
    }
  });

  test("whole francs rounded to a given total", () => {
    assert.deepEqual(roundToTotal([12 * 10.5, 12 * 10.5], 21), [11, 10]);
    assert.deepEqual(roundToTotal([12 * 10.5, 12 * 10.5], 22), [11, 11]);
    assert.deepEqual(roundToTotal([], 0), []);
  });
});

describe("compareBudget", () => {
  const lines = [
    { id: "a", category: "HOSTING" as const, amount: 40_000 },
    { id: "b", category: "SMS" as const, amount: 60_000 },
    { id: "c", category: "SMS" as const, amount: 20_000 },
  ];

  test("sums lines per category beside what was spent", () => {
    const comparison = compareBudget(lines, new Map([["HOSTING", 30_000], ["SMS", 100_000]]));
    const [hosting, sms] = comparison.rows;
    assert.equal(hosting.category, "HOSTING");
    assert.deepEqual([hosting.budgeted, hosting.actual, hosting.remaining, hosting.percent], [40_000, 30_000, 10_000, 75]);
    assert.deepEqual([sms.budgeted, sms.actual, sms.remaining, sms.percent], [80_000, 100_000, -20_000, 125]);
    assert.deepEqual(sms.lines.map((line) => line.id), ["b", "c"]);
    assert.deepEqual([comparison.budgeted, comparison.actual, comparison.remaining], [120_000, 130_000, -10_000]);
  });

  test("shows spending nobody budgeted for, and lists categories in their order", () => {
    const comparison = compareBudget(lines, new Map([["EQUIPMENT", 9_000], ["HOSTING", 1]]));
    assert.deepEqual(comparison.rows.map((row) => row.category), ["HOSTING", "SMS", "EQUIPMENT"]);
    const equipment = comparison.rows[2];
    assert.deepEqual([equipment.budgeted, equipment.percent, equipment.lines.length], [0, null, 0]);
  });

  test("leaves out a category with neither", () => {
    assert.deepEqual(compareBudget([], new Map()).rows, []);
    assert.equal(compareBudget([], new Map()).percent, null);
  });
});

describe("budget line form", () => {
  const line = { period: "sep-dec-2026", kind: "COST", category: "HOSTING", amount: "60,000", description: "", schoolId: "" };

  test("an amount becomes whole francs; blank details and school are none", () => {
    const data = budgetLineSchema.parse(line);
    assert.equal(data.amount, 60_000);
    assert.equal(data.description, undefined);
    assert.equal(data.schoolId, undefined);
  });

  test("needs a category, and only revenue names a school", () => {
    assert.ok(!budgetLineSchema.safeParse({ ...line, category: "" }).success);
    assert.ok(!budgetLineSchema.safeParse({ ...line, schoolId: "school-1" }).success);
    assert.ok(budgetLineSchema.safeParse({ ...line, kind: "REVENUE", schoolId: "school-1" }).success);
  });

  test("details are at most 80 characters; an edit names its line", () => {
    assert.ok(!budgetLineSchema.safeParse({ ...line, description: "x".repeat(81) }).success);
    assert.ok(!updateBudgetLineSchema.safeParse({ category: "SMS", amount: "1" }).success);
    assert.ok(updateBudgetLineSchema.safeParse({ lineId: "l1", category: "SMS", amount: "1" }).success);
  });
});

describe("pace of a budget (stage 2)", () => {
  test("months counted so far, in the current period only", () => {
    const sepDec = { startYear: 2026, part: 1 } as const;
    assert.equal(monthsElapsed(sepDec, day("2026-09-01")), 1);
    assert.equal(monthsElapsed(sepDec, day("2026-11-16")), 3);
    assert.equal(monthsElapsed(sepDec, day("2026-12-31")), 4);
    assert.equal(monthsElapsed(sepDec, day("2027-01-02")), null, "ended");
    assert.equal(monthsElapsed({ startYear: 2026, part: 2 }, day("2026-11-16")), null, "not begun");
    assert.equal(monthsElapsed({ startYear: 2026, part: 2 }, day("2027-02-10")), 2);
  });

  test("on pace when used no faster than the months gone by", () => {
    // Month 3 of 4: 90,000 of 120,000 is exactly on pace.
    assert.deepEqual(paceOf(120_000, 90_000, 3), { projected: 120_000, ahead: false });
    assert.deepEqual(paceOf(120_000, 90_001, 3), { projected: 120_001, ahead: true });
    assert.deepEqual(paceOf(120_000, 10_000, 3), { projected: 13_333, ahead: false });
  });

  test("over budget is over budget, not ahead of pace", () => {
    assert.equal(paceOf(120_000, 120_001, 3)?.ahead, false);
    assert.equal(paceOf(120_000, 120_000, 3)?.ahead, true, "all of it used with a month to go");
    assert.equal(paceOf(120_000, 120_000, 4)?.ahead, false, "all of it used in the last month");
  });

  test("no pace without a budget or outside the current period", () => {
    assert.equal(paceOf(0, 5_000, 2), null);
    assert.equal(paceOf(120_000, 5_000, null), null);
  });

  test("the comparison carries a pace per category and for the total", () => {
    const lines = [
      { category: "HOSTING" as const, amount: 40_000 },
      { category: "SMS" as const, amount: 80_000 },
    ];
    const actuals = new Map([["HOSTING", 40_000], ["SMS", 20_000], ["OTHER", 5_000]] as const);
    const comparison = compareBudget(lines, new Map(actuals), 2);
    const [hosting, sms, other] = comparison.rows;
    assert.equal(hosting.pace?.ahead, true, "all of it in month 2");
    assert.equal(sms.pace?.ahead, false);
    assert.equal(other.pace, null, "not budgeted");
    assert.deepEqual(comparison.pace, { projected: 130_000, ahead: true }, "65,000 of 120,000 by month 2 is past half");
    assert.equal(compareBudget(lines, new Map(actuals)).rows[0].pace, null, "no pace when not asked");
  });
});
