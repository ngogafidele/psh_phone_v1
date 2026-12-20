import { type TableSheet, toKigaliWallClock } from "@/lib/excel/workbook";
import { categoryLabel, formatFrancs, PERIOD_MONTHS, type BudgetComparison, type BudgetRow } from "@/lib/finance";
import { formatDate } from "@/lib/format";
import { BUDGET_HISTORY_LIMIT, type BudgetChangeRow, type BudgetLineRow, type BudgetView } from "@/lib/queries/finance";

/**
 * One period's budget as a download (stage 3, 2026-11-16), from the same
 * figures the budget page shows: a summary, costs and revenue by category,
 * every line, and the history. Amounts are whole francs as numbers, so Excel
 * can add them up; the PDF prints them with thousands separators.
 */

/** The lines under every table's title. */
function periodMeta(view: BudgetView) {
  const progress =
    view.elapsed === null ? null : `Month ${view.elapsed} of ${PERIOD_MONTHS}; actual figures are counted to date.`;
  const timing =
    view.timing === "future" ? "Not started: no actual figures yet." : view.timing === "past" ? "Ended." : progress;
  return [`${formatDate(view.start)} – ${formatDate(view.end)}`, timing, "Amounts in Rwandan francs (RWF)."];
}

const percent = (value: number | null) => (value === null ? null : `${value}%`);

type SummaryRow = { label: string; budgeted: number; actual: number; difference: number };

export function budgetSummaryTable(view: BudgetView): TableSheet<SummaryRow> {
  const { costs, revenue } = view;
  return {
    name: "Summary",
    title: "Summary",
    meta: periodMeta(view),
    columns: [
      { header: "", width: 12, value: (row) => row.label },
      { header: "Budgeted", width: 14, value: (row) => row.budgeted },
      { header: "Actual", width: 14, value: (row) => row.actual },
      { header: "Actual less budgeted", width: 20, value: (row) => row.difference },
    ],
    rows: [
      { label: "Costs", budgeted: costs.budgeted, actual: costs.actual, difference: costs.actual - costs.budgeted },
      { label: "Revenue", budgeted: revenue.budgeted, actual: revenue.actual, difference: revenue.actual - revenue.budgeted },
      {
        label: "Net",
        budgeted: revenue.budgeted - costs.budgeted,
        actual: revenue.actual - costs.actual,
        difference: revenue.actual - costs.actual - (revenue.budgeted - costs.budgeted),
      },
    ],
  };
}

/** The pace column: only for costs in the current period. */
function paceText(row: Pick<BudgetRow<BudgetLineRow>, "pace">) {
  if (!row.pace) return null;
  return row.pace.ahead ? `Ahead of pace: on course for ${formatFrancs(row.pace.projected)}` : "On pace";
}

type CategoryRow = Pick<BudgetRow<BudgetLineRow>, "label" | "budgeted" | "actual" | "remaining" | "percent" | "pace">;

export function budgetCategoryTable(view: BudgetView, kind: "COST" | "REVENUE"): TableSheet<CategoryRow> {
  const isCost = kind === "COST";
  const comparison: BudgetComparison<BudgetLineRow> = isCost ? view.costs : view.revenue;
  const rows: CategoryRow[] = [...comparison.rows, { ...comparison, label: "Total" }];

  return {
    name: isCost ? "Costs" : "Revenue",
    title: isCost ? "Costs by category" : "Revenue by category",
    meta: [
      `${view.label}.`,
      isCost
        ? "Remaining is budgeted less spent; a negative figure is over budget."
        : "Still to come is expected less received; a negative figure is above plan.",
    ],
    columns: [
      { header: "Category", width: 16, value: (row) => (row.budgeted === 0 && row.label !== "Total" ? `${row.label} (not budgeted)` : row.label) },
      { header: isCost ? "Budgeted" : "Expected", width: 14, value: (row) => row.budgeted },
      { header: isCost ? "Spent" : "Received", width: 14, value: (row) => row.actual },
      { header: isCost ? "Remaining" : "Still to come", width: 14, value: (row) => row.remaining },
      { header: isCost ? "Used" : "Received %", width: 11, value: (row) => percent(row.percent) },
      ...(isCost && view.elapsed !== null
        ? [{ header: "Pace", width: 34, value: (row: CategoryRow) => paceText(row) }]
        : []),
    ],
    rows: comparison.rows.length === 0 ? [] : rows,
    footnote:
      comparison.rows.length === 0
        ? isCost
          ? "No costs planned or spent in this period."
          : "No revenue expected or received in this period."
        : null,
  };
}

type LineRow = BudgetLineRow & { kind: "COST" | "REVENUE" };

export function budgetLinesTable(view: BudgetView): TableSheet<LineRow> {
  const lines: LineRow[] = [
    ...view.costs.rows.flatMap((row) => row.lines.map((line) => ({ ...line, kind: "COST" as const }))),
    ...view.revenue.rows.flatMap((row) => row.lines.map((line) => ({ ...line, kind: "REVENUE" as const }))),
  ];

  return {
    name: "Lines",
    title: "Budget lines",
    meta: [`${view.label}: every planned cost and expected payment.`],
    columns: [
      { header: "Kind", width: 9, value: (line) => (line.kind === "COST" ? "Cost" : "Revenue") },
      { header: "Category", width: 14, value: (line) => categoryLabel(line.category) },
      { header: "Details", width: 30, value: (line) => line.description },
      { header: "School", width: 24, value: (line) => line.school?.name ?? null },
      { header: "Amount", width: 13, value: (line) => line.amount },
      { header: "Last changed by", width: 20, value: (line) => line.updatedBy },
    ],
    rows: lines,
    footnote: lines.length === 0 ? "Nothing has been budgeted for this period yet." : null,
  };
}

const ACTIONS = { CREATED: "Added", UPDATED: "Changed", REMOVED: "Removed" } as const;

export function budgetHistoryTable(view: BudgetView): TableSheet<BudgetChangeRow> {
  return {
    // Not "History": Excel reserves that sheet name and ExcelJS refuses it.
    name: "Changes",
    title: "Budget history",
    meta: [`${view.label}: each line as it stood after every change, newest first.`, "Times are Kigali time."],
    columns: [
      { header: "When", width: 17, value: (change) => toKigaliWallClock(change.changedAt), format: "datetime" },
      { header: "By", width: 20, value: (change) => change.changedBy },
      { header: "Change", width: 9, value: (change) => ACTIONS[change.action] },
      { header: "Kind", width: 9, value: (change) => (change.kind === "COST" ? "Cost" : "Revenue") },
      { header: "Category", width: 14, value: (change) => categoryLabel(change.category) },
      { header: "Details", width: 26, value: (change) => change.description },
      { header: "School", width: 22, value: (change) => change.school },
      { header: "Amount", width: 13, value: (change) => change.amount },
    ],
    rows: view.history,
    footnote:
      view.history.length === 0
        ? "No changes yet."
        : view.history.length >= BUDGET_HISTORY_LIMIT
          ? `Only the latest ${BUDGET_HISTORY_LIMIT} changes are listed.`
          : null,
  };
}
