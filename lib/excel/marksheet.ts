import type { SheetColumn, TableSheet } from "@/lib/excel/workbook";
import { cellKey, cellText, type Marksheet, type MarksheetRow } from "@/lib/marksheet";

/**
 * A class's marksheet as an Excel table (2026-12-15, stage 3): one header row,
 * each subject's columns named by its code and part ("ENG CAT /50", "ENG
 * Total /100"; the year: "ENG T1 /100", "ENG Year /300"), so the sheet sorts
 * and filters like every other export. A TVET module is named by its code
 * here too, though the page and PDF write its name (2026-12-17): a name in
 * every column's header would make the sheet very wide. The PDF prints the same model with the
 * subject over its parts instead (`lib/pdf/marksheet.ts`).
 */
export function marksheetTable(
  sheet: Marksheet,
  options: { title: string; meta: string[] },
): TableSheet<MarksheetRow> {
  const subjectColumns: SheetColumn<MarksheetRow>[] = sheet.groups.flatMap((group) => {
    const name = group.code ?? group.label;
    return group.columns.map((column) => ({
      header: `${name} ${column.label}${column.outOf !== null ? ` /${column.outOf}` : ""}`,
      width: Math.max(9, name.length + column.label.length + 6),
      value: (row: MarksheetRow) => cellText(row.cells[cellKey(group, column)] ?? null),
    }));
  });

  return {
    name: "Marksheet",
    title: options.title,
    meta: options.meta,
    columns: [
      { header: "Pos.", width: 6, value: (row) => row.position, format: "integer" },
      { header: "Student ID", width: 15, value: (row) => row.studentNumber, format: "text" },
      { header: "Name", width: 26, value: (row) => row.name },
      ...subjectColumns,
      { header: `Total /${sheet.totalOutOf}`, width: 11, value: (row) => row.total },
      { header: "%", width: 8, value: (row) => row.percentage },
    ],
    rows: sheet.rows,
    footnote: sheet.rows.length === 0 ? "No students to list." : null,
  };
}
