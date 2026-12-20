import type { TableSheet } from "@/lib/excel/workbook";

/**
 * A page's figures — its stat cards — as a two-column table (2026-10-27), for
 * downloads of pages that summarise rather than list: the school dashboard,
 * the Students overview, the Discipline dashboard.
 */

export type SummaryRow = { label: string; value: string | number | null };

export function summaryTable(
  title: string,
  rows: SummaryRow[],
  meta: (string | null)[] = [],
): TableSheet<SummaryRow> {
  return {
    name: "Summary",
    title,
    meta,
    columns: [
      { header: "Figure", width: 28, value: (r) => r.label },
      { header: "Value", width: 40, value: (r) => r.value },
    ],
    rows,
  };
}
