// Relative imports only: `prisma/verify-excel-import.mts` runs this under node.
import ExcelJS from "exceljs";

/**
 * Reading an uploaded workbook.
 *
 * Everything here treats the file as hostile. It is parsed in memory, so the
 * byte cap is also the defence against a zip that inflates to gigabytes; the
 * signature check refuses anything that is not a zip before ExcelJS sees it;
 * and cells are flattened to plain values so nothing downstream has to know
 * about formulas, rich text or hyperlinks.
 */

/** Well above a 1,000-row roster (~100 KB), well below what hurts the server. */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export type PlainCell = string | number | boolean | Date | null;

export type SheetRow = {
  /** 1-based, as Excel shows it — what error messages point at. */
  rowNumber: number;
  cells: PlainCell[];
};

export type ReadResult =
  | { ok: true; workbook: ExcelJS.Workbook }
  | { ok: false; error: string };

/** An .xlsx is a zip archive; every zip starts "PK\x03\x04". */
function looksLikeXlsx(bytes: Uint8Array) {
  return (
    bytes.length > 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

export async function readWorkbook(bytes: Uint8Array): Promise<ReadResult> {
  if (bytes.byteLength === 0) {
    return { ok: false, error: "That file is empty." };
  }

  if (bytes.byteLength > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: "That file is larger than 2 MB. Split it into smaller files.",
    };
  }

  // Checked on the bytes, not the name or MIME type, which the browser takes
  // from the file extension. An old .xls or a renamed CSV is refused here.
  if (!looksLikeXlsx(bytes)) {
    return {
      ok: false,
      error:
        "That is not an Excel (.xlsx) file. If it is an older .xls or a CSV, open it in Excel and save it as .xlsx.",
    };
  }

  const workbook = new ExcelJS.Workbook();

  try {
    // ExcelJS types its input as its own ArrayBuffer-shaped interface; a Node
    // Buffer is what it actually reads.
    await workbook.xlsx.load(
      Buffer.from(bytes) as unknown as ExcelJS.Buffer,
    );
  } catch {
    return {
      ok: false,
      error: "That file could not be read as a spreadsheet. It may be damaged or password-protected.",
    };
  }

  return { ok: true, workbook };
}

/** A cell's value with formulas, rich text and hyperlinks reduced to data. */
export function plainValue(value: ExcelJS.CellValue): PlainCell {
  if (value === null || value === undefined) {
    return null;
  }

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    value instanceof Date
  ) {
    return value;
  }

  if (typeof value === "object") {
    if ("richText" in value) {
      return value.richText.map((run) => run.text).join("");
    }

    // A formula is read as the result Excel last computed, never evaluated.
    if ("formula" in value || "sharedFormula" in value) {
      const result = (value as ExcelJS.CellFormulaValue).result;
      return result === undefined ||
        (typeof result === "object" && !(result instanceof Date))
        ? null
        : result;
    }

    if ("hyperlink" in value) {
      const text = (value as ExcelJS.CellHyperlinkValue).text as unknown;
      return typeof text === "string"
        ? text
        : plainValue(text as ExcelJS.CellValue);
    }
  }

  // Error cells (#N/A, #REF!) and anything unrecognised carry no data.
  return null;
}

export function isBlank(cell: PlainCell) {
  return cell === null || (typeof cell === "string" && cell.trim() === "");
}

/**
 * Every non-empty row of a worksheet, cells indexed from 0 for column A.
 * Rows that are blank in every cell are dropped, so a stray format applied to
 * row 5,000 does not become 4,000 empty students.
 */
export function sheetRows(worksheet: ExcelJS.Worksheet): SheetRow[] {
  const rows: SheetRow[] = [];

  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const cells: PlainCell[] = [];

    row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
      cells[columnNumber - 1] = plainValue(cell.value);
    });

    for (let i = 0; i < cells.length; i++) {
      if (cells[i] === undefined) cells[i] = null;
    }

    if (!cells.every(isBlank)) {
      rows.push({ rowNumber, cells });
    }
  });

  return rows;
}

/** Header text reduced to letters and digits: "Date of birth *" → "dateofbirth". */
export function normaliseHeader(value: PlainCell) {
  return typeof value === "string"
    ? value.toLowerCase().replace(/[^a-z0-9]/g, "")
    : "";
}

/** A cell as trimmed text, or undefined when blank. */
export function cellText(cell: PlainCell): string | undefined {
  if (cell === null) return undefined;

  if (cell instanceof Date) return isoDate(cell);

  // A phone number typed into a number cell loses its leading zero
  // (788123456), which the phone normaliser still accepts.
  if (typeof cell === "number") return String(cell);

  const text = String(cell).trim();

  return text === "" ? undefined : text;
}

/**
 * "YYYY-MM-DD" from a Date ExcelJS produced. ExcelJS reads a date serial as
 * UTC; a second is added before truncating because a serial's float error can
 * land on 23:59:59.999 of the day before.
 */
function isoDate(value: Date) {
  return new Date(value.getTime() + 1000).toISOString().slice(0, 10);
}

/** Excel's day zero, accounting for its fictional 29 Feb 1900. */
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);

function validUtcDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));

  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? date
    : null;
}

export type DateReading =
  | { ok: true; value: string | undefined }
  | { ok: false };

/**
 * A date cell as "YYYY-MM-DD" — the shape the student schema validates.
 *
 * Accepts a real date cell, a bare serial number (a date column that lost its
 * format), ISO text, and day-first text (31/01/2014, 31-01-2014, 31.01.2014),
 * which is how dates are written in Rwanda. Month-first is not guessed at:
 * 03/04/2014 is 3 April. Impossible dates such as 31/02/2014 are refused
 * rather than rolled over into March.
 */
export function cellDate(cell: PlainCell): DateReading {
  if (isBlank(cell)) {
    return { ok: true, value: undefined };
  }

  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime())
      ? { ok: false }
      : { ok: true, value: isoDate(cell) };
  }

  if (typeof cell === "number") {
    // Serials between 1 (1900) and 2958465 (9999) are dates; anything else is not.
    if (cell < 1 || cell > 2958465) return { ok: false };

    return {
      ok: true,
      value: isoDate(new Date(EXCEL_EPOCH_MS + Math.round(cell) * 86_400_000)),
    };
  }

  const text = String(cell).trim();

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const dayFirst = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);

  const parts = iso
    ? { year: +iso[1]!, month: +iso[2]!, day: +iso[3]! }
    : dayFirst
      ? { year: +dayFirst[3]!, month: +dayFirst[2]!, day: +dayFirst[1]! }
      : null;

  const date = parts ? validUtcDate(parts.year, parts.month, parts.day) : null;

  return date ? { ok: true, value: date.toISOString().slice(0, 10) } : { ok: false };
}
