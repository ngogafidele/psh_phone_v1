// Relative imports only, so the import template and the verification script
// can build workbooks under plain node without the bundler's "@/" alias.
import ExcelJS from "exceljs";

/**
 * Shared building blocks for every Excel export.
 *
 * Server-only: ExcelJS pulls in zip and stream machinery that has no business
 * in a client bundle. Exports are built in memory and returned as one buffer,
 * for the same reason the PDFs are — every export is bounded, and a buffer lets
 * the response carry a Content-Length.
 */

export const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// Mirrors the on-screen palette (context/ui-tokens.md), as the PDFs do.
const INK = "FF0F172A";
const MUTED = "FF64748B";
const RULE = "FFE2E8F0";
const BAND = "FFF1F5F9";

export type CellInput = string | number | Date | null | undefined;

export type SheetColumn<T> = {
  header: string;
  /** Width in characters, as Excel measures it. */
  width: number;
  value: (row: T, index: number) => CellInput;
  /**
   * `date` for values stored at UTC midnight (dates of birth, incident dates);
   * `datetime` for moments, which must go through `toKigaliWallClock` first;
   * `text` keeps Excel from reading an ID or phone number as a number.
   */
  format?: "date" | "datetime" | "text" | "integer";
  /**
   * Show a value's line breaks ("Mathematics\nJ. Uwase"), top-aligned, as a
   * timetable's cells need. Only the table's own cells, not the title above.
   */
  wrap?: boolean;
  /**
   * The PDF's heading instead of `header`, written vertically on one line
   * that never breaks (a TVET module's name, 2026-12-17). The Excel keeps
   * `header`.
   */
  turnedHeader?: string;
};

export type TableSheet<T> = {
  /** Tab name. Excel caps it at 31 characters and forbids []:*?/\ */
  name: string;
  title: string;
  /** Lines under the title: school, year, filters, "generated at". */
  meta?: (string | null | undefined)[];
  columns: SheetColumn<T>[];
  rows: T[];
  /** Shown under the table, e.g. a truncation notice. */
  footnote?: string | null;
};

const NUM_FMT: Record<NonNullable<SheetColumn<unknown>["format"]>, string> = {
  date: "dd/mm/yyyy",
  datetime: "dd/mm/yyyy hh:mm",
  text: "@",
  integer: "0",
};

export function createWorkbook(schoolName: string): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();

  workbook.creator = schoolName;
  workbook.created = new Date();

  return workbook;
}

/** Excel rejects some characters in tab names and anything over 31 long. */
export function safeSheetName(name: string) {
  return name.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31) || "Sheet";
}

/**
 * A titled table: heading lines, a banded header row with filters, and the
 * header frozen so it stays in view while scrolling a long roster.
 */
export function addTableSheet<T>(
  workbook: ExcelJS.Workbook,
  sheet: TableSheet<T>,
): ExcelJS.Worksheet {
  const worksheet = workbook.addWorksheet(safeSheetName(sheet.name));

  worksheet.columns = sheet.columns.map((column) => ({
    width: column.width,
    style: column.format ? { numFmt: NUM_FMT[column.format] } : {},
  }));

  const titleRow = worksheet.addRow([sheet.title]);
  titleRow.font = { bold: true, size: 14, color: { argb: INK } };

  for (const line of sheet.meta ?? []) {
    if (!line) continue;
    const row = worksheet.addRow([line]);
    row.font = { color: { argb: MUTED } };
  }

  worksheet.addRow([]);

  const header = worksheet.addRow(sheet.columns.map((column) => column.header));
  const headerRowNumber = header.number;

  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: INK } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BAND } };
    cell.border = { bottom: { style: "thin", color: { argb: RULE } } };
    cell.alignment = { vertical: "middle" };
  });

  const wraps = sheet.columns.some((column) => column.wrap);

  sheet.rows.forEach((row, index) => {
    const added = worksheet.addRow(
      sheet.columns.map((column) => column.value(row, index) ?? null),
    );

    if (wraps) {
      sheet.columns.forEach((column, position) => {
        if (column.wrap) {
          added.getCell(position + 1).alignment = { wrapText: true, vertical: "top" };
        }
      });
    }
  });

  worksheet.views = [{ state: "frozen", ySplit: headerRowNumber }];

  if (sheet.rows.length > 0) {
    worksheet.autoFilter = {
      from: { row: headerRowNumber, column: 1 },
      to: {
        row: headerRowNumber + sheet.rows.length,
        column: sheet.columns.length,
      },
    };
  }

  if (sheet.footnote) {
    worksheet.addRow([]);
    const note = worksheet.addRow([sheet.footnote]);
    note.font = { italic: true, color: { argb: MUTED } };
  }

  return worksheet;
}

/**
 * Excel has no time zones: a cell holds wall-clock time, and ExcelJS writes a
 * Date's UTC fields. Kigali is UTC+2 all year round (no daylight saving), so
 * shifting by two hours makes the cell read what the school's clock read —
 * the same zone `formatDateTime` uses on screen.
 */
export function toKigaliWallClock(value: Date | null | undefined) {
  return value ? new Date(value.getTime() + 2 * 60 * 60 * 1000) : null;
}

/** A filename the browser and the file system will both accept. */
export function slugify(value: string, fallback = "export") {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || fallback
  );
}

/** "kigali-heights-academy-students-2026-09-26.xlsx" */
export function exportFilename(...parts: string[]) {
  const stem = parts.map((part) => slugify(part)).join("-");

  return `${stem}-${new Date().toISOString().slice(0, 10)}.xlsx`;
}

export async function workbookToBuffer(workbook: ExcelJS.Workbook) {
  // ExcelJS types its return as its own ArrayBuffer-shaped interface; at
  // runtime under Node it is a Buffer.
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** The download response every Excel route returns. */
export async function workbookResponse(
  workbook: ExcelJS.Workbook,
  filename: string,
) {
  const bytes = await workbookToBuffer(workbook);

  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": XLSX_CONTENT_TYPE,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `attachment; filename="${filename}"`,
      // Every export reflects the data as it stands right now.
      "Cache-Control": "no-store",
    },
  });
}
