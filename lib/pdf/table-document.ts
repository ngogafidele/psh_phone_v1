import PDFDocument from "pdfkit";

import { fetchImageAsPng } from "@/lib/cloudinary";
import type { CellInput, TableSheet } from "@/lib/excel/workbook";
import { slugify } from "@/lib/excel/workbook";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import type { MarksAnalysis } from "@/lib/marks-analysis";
import { drawMarksAnalysis } from "@/lib/pdf/marks-analysis";
import {
  MIN_PRINT_SIZE,
  PRINT_BAND,
  PRINT_INK,
  PRINT_RULE,
  PRINT_SECONDARY,
  PRINT_WARNING,
} from "@/lib/pdf/print-style";

/**
 * Any page's data as a printed A4 table (2026-10-27): the PDF beside an Excel
 * download. It is drawn from the very `TableSheet` the workbook is built
 * from, so the two files list the same rows, columns and wording.
 *
 * A sheet whose Excel widths add up to more than portrait holds is printed
 * landscape; on the page, columns are fitted to their content
 * (`columnWidths`). Cells wrap, the header repeats on every page, and the
 * footer carries "Page n of m". A column with a `turnedHeader` has it written
 * upwards on one line that never breaks (2026-12-17), so a long name costs
 * the header's height, not the column's width.
 *
 * Server-only: PDFKit reaches for `fs` for its font metrics.
 */

export type TableDocument = {
  school: { name: string; location: string };
  /** PNG bytes, or null to print the school's name alone. */
  logo: Buffer | null;
  /** The document's heading, e.g. "Staff Directory". */
  title: string;
  /** One or more tables, each under its own heading after the first. */
  tables: PrintTable[];
  /** A marks analysis printed after the tables (2026-12-16), or none. */
  analysis?: PrintAnalysis | null;
  printedAt: Date;
};

/** A marks analysis and the heading it prints under. */
export type PrintAnalysis = { heading: string; analysis: MarksAnalysis };

/** A sheet reduced to printable text, so tables of any row type can share a document. */
export type PrintTable = {
  title: string;
  meta: string[];
  /** `width` is Excel's, in characters: it decides only the orientation. */
  columns: { header: string; width: number; align?: "center" | "right"; turned?: boolean }[];
  cells: string[][];
  footnote: string | null;
};

const INK = PRINT_INK;
const MUTED = PRINT_SECONDARY;

const MARGIN = 36;
const LOGO_SIZE = 48;
const CELL_SIZE = MIN_PRINT_SIZE;
const CELL_PAD = 4;
/** A cell is cut (with "…") past this, so one long note cannot outgrow a page. */
const MAX_CELL_HEIGHT = 180;
/** Sheets wider than this many characters are printed landscape. */
const PORTRAIT_CHARACTERS = 110;

const EMPTY = "—";
const NBSP = String.fromCharCode(0xa0);

/**
 * Writes a cell as the screen shows it. A `datetime` value has already been
 * moved to Kigali wall-clock time for Excel (`toKigaliWallClock`), so it is
 * read back in UTC rather than shifted a second time.
 */
function cellText(value: CellInput, format: string | undefined): string {
  if (value === null || value === undefined || value === "") {
    return EMPTY;
  }

  if (value instanceof Date) {
    // Non-breaking spaces: a date reads badly split over three lines.
    if (format === "datetime") {
      return new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      })
        .format(value)
        .replace(/ /g, NBSP);
    }

    return formatDate(value).replace(/ /g, NBSP);
  }

  if (typeof value === "number") {
    return format === "text" ? String(value) : formatNumber(value);
  }

  return value;
}

export function toPrintTable<T>(sheet: TableSheet<T>): PrintTable {
  return {
    title: sheet.title,
    meta: (sheet.meta ?? []).filter((line): line is string => Boolean(line)),
    columns: sheet.columns.map((column) => ({
      header: column.turnedHeader ?? column.header,
      width: column.width,
      align: column.format === "integer" ? "center" : undefined,
      turned: column.turnedHeader !== undefined,
    })),
    cells: sheet.rows.map((row, index) =>
      sheet.columns.map((column) => cellText(column.value(row, index), column.format)),
    ),
    footnote: sheet.footnote ?? null,
  };
}

export function buildTablePdf(document: TableDocument): Promise<Buffer> {
  const widest = Math.max(
    ...document.tables.map((table) =>
      table.columns.reduce((sum, column) => sum + column.width, 0),
    ),
  );

  const doc = new PDFDocument({
    size: "A4",
    layout: widest > PORTRAIT_CHARACTERS ? "landscape" : "portrait",
    margin: MARGIN,
    bufferPages: true,
    info: { Title: `${document.title} — ${document.school.name}`, Author: document.school.name },
  });

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;

  let y = drawLetterhead(doc, document, left, right);

  document.tables.forEach((table, index) => {
    y = drawTable(doc, table, left, right, y, index === 0 && document.tables.length === 1);
  });

  if (document.analysis) {
    drawMarksAnalysis(doc, document.analysis.analysis, document.analysis.heading, left, right, y);
  }

  drawFooters(doc, document);

  doc.end();

  return done;
}

function drawLetterhead(doc: PDFDocument, document: TableDocument, left: number, right: number) {
  const top = doc.page.margins.top;
  let textLeft = left;

  if (document.logo) {
    try {
      doc.image(document.logo, left, top, { fit: [LOGO_SIZE, LOGO_SIZE], align: "center", valign: "center" });
      textLeft = left + LOGO_SIZE + 12;
    } catch {
      // An image PDFKit cannot read: the document is still valid without it.
    }
  }

  const textWidth = right - textLeft;

  doc
    .font("Helvetica-Bold")
    .fontSize(14)
    .fillColor(INK)
    .text(document.school.name, textLeft, top + 6, { width: textWidth, lineBreak: false, ellipsis: true });

  doc
    .font("Helvetica")
    .fontSize(MIN_PRINT_SIZE)
    .fillColor(MUTED)
    .text(document.school.location, textLeft, doc.y + 2, { width: textWidth, lineBreak: false, ellipsis: true });

  const rule = Math.max(top + LOGO_SIZE, doc.y) + 10;
  doc.moveTo(left, rule).lineTo(right, rule).lineWidth(1).strokeColor(PRINT_RULE).stroke();

  doc
    .font("Helvetica-Bold")
    .fontSize(16)
    .fillColor(INK)
    .text(document.title, left, rule + 14, { width: right - left });

  return doc.y + 4;
}

/**
 * One table: its heading (the document's own when it is the only one), its
 * meta lines, then the rows. Returns where the next table may start.
 */
function drawTable(
  doc: PDFDocument,
  table: PrintTable,
  left: number,
  right: number,
  top: number,
  isOnlyTable: boolean,
) {
  const width = right - left;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const widths = columnWidths(doc, table, width);

  let y = top;

  // A heading needs room for itself, the column header and a row beneath it.
  if (y + 80 > bottom()) {
    doc.addPage();
    y = doc.page.margins.top;
  }

  if (!isOnlyTable) {
    doc
      .font("Helvetica-Bold")
      .fontSize(12)
      .fillColor(INK)
      .text(table.title, left, y + 10, { width });
    y = doc.y;
  }

  doc.font("Helvetica").fontSize(MIN_PRINT_SIZE).fillColor(MUTED);

  for (const line of table.meta) {
    doc.text(line, left, y + 2, { width });
    y = doc.y;
  }

  y += 10;

  if (table.cells.length === 0) {
    doc
      .font("Helvetica-Oblique")
      .fontSize(CELL_SIZE)
      .fillColor(MUTED)
      .text(table.footnote ?? "Nothing to list.", left, y, { width });

    return doc.y + 8;
  }

  y = drawColumnHeader(doc, table, widths, left, y);

  table.cells.forEach((row, index) => {
    const height = rowHeight(doc, row, widths);

    if (y + height > bottom()) {
      doc.addPage();
      y = drawColumnHeader(doc, table, widths, left, doc.page.margins.top);
    }

    if (index % 2 === 1) {
      doc.rect(left, y, width, height).fill(PRINT_BAND);
    }

    drawRow(doc, table, row, widths, left, y);
    y += height;
  });

  if (table.footnote) {
    doc
      .font("Helvetica-Oblique")
      .fontSize(CELL_SIZE)
      .fillColor(PRINT_WARNING)
      .text(table.footnote, left, y + 6, { width });
    y = doc.y;
  }

  return y + 8;
}

const innerWidth = (width: number) => Math.max(width - CELL_PAD * 2, 1);

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/**
 * Widths fitted to what the table holds, not scaled from Excel's: each column
 * is at least as wide as its longest word (header included), so a name, an ID
 * or a phone number never breaks mid-word where that can be helped, and the
 * room left goes to the columns with the most text. Only when the words alone
 * overflow the page is everything scaled down, and a long one wraps.
 */
function columnWidths(doc: PDFDocument, table: PrintTable, available: number) {
  // A couple of points over the measure, or PDFKit may still wrap the word.
  const padded = (width: number) => width + CELL_PAD * 2 + 2;

  const measure = (text: string, font: string) => {
    doc.font(font).fontSize(CELL_SIZE);
    // Ordinary spaces only: a non-breaking one holds its words together.
    const words = text.split(/[ \t\n]+/).filter(Boolean);

    return {
      word: Math.max(0, ...words.map((word) => doc.widthOfString(word))),
      whole: doc.widthOfString(text),
    };
  };

  const minimum: number[] = [];
  const natural: number[] = [];

  table.columns.forEach((column, i) => {
    // A turned header stands one line thick, however long it is.
    const header = column.turned
      ? { word: turnedThickness(doc), whole: turnedThickness(doc) }
      : measure(headerLabel(column), "Helvetica-Bold");
    let word = header.word;
    let whole = header.whole;

    for (const row of table.cells) {
      const cell = measure(row[i], "Helvetica");
      word = Math.max(word, cell.word);
      whole = Math.max(whole, cell.whole);
    }

    minimum.push(padded(word));
    natural.push(padded(Math.max(word, whole)));
  });

  const least = sum(minimum);

  if (least >= available) {
    // The longest words cannot all fit: the widest columns share one cap, so
    // only their words (an email address, say) wrap, and every narrow column
    // — an ID, a phone number, a date — stays whole.
    const sorted = [...minimum].sort((a, b) => a - b);
    let below = 0;

    for (let k = 0; k < sorted.length; k++) {
      const cap = (available - below) / (sorted.length - k);

      if (sorted[k] >= cap) {
        return minimum.map((width) => Math.min(width, cap));
      }

      below += sorted[k];
    }
  }

  const wanted = sum(natural);

  if (wanted <= available) {
    // Everything fits on one line; the room left is shared out evenly by size.
    return natural.map((width) => (width / wanted) * available);
  }

  const spare = available - least;
  const room = natural.map((width, i) => width - minimum[i]);
  const roomTotal = sum(room);

  return minimum.map((width, i) => width + (room[i] / roomTotal) * spare);
}

/** A header as printed: in capitals, but a turned one (a name) as written. */
const headerLabel = (column: PrintTable["columns"][number]) =>
  column.turned ? column.header : column.header.toUpperCase();

/** How wide a turned header stands: one line of bold header text. */
function turnedThickness(doc: PDFDocument) {
  doc.font("Helvetica-Bold").fontSize(CELL_SIZE);
  return doc.currentLineHeight();
}

function drawColumnHeader(
  doc: PDFDocument,
  table: PrintTable,
  widths: number[],
  left: number,
  y: number,
) {
  doc.font("Helvetica-Bold").fontSize(CELL_SIZE).fillColor(INK);

  const labels = table.columns.map(headerLabel);
  // A turned header runs up its full length on one line: the row is as tall
  // as the longest, and the other headers sit at its foot.
  const turnedRun = Math.max(
    0,
    ...labels.map((label, i) => (table.columns[i].turned ? Math.ceil(doc.widthOfString(label)) + 2 : 0)),
  );
  const flat = Math.max(
    0,
    ...labels.map((label, i) =>
      table.columns[i].turned ? 0 : doc.heightOfString(label, { width: innerWidth(widths[i]) }),
    ),
  );
  const height = Math.max(flat, turnedRun) + 10;
  const thickness = turnedThickness(doc);

  let x = left;

  labels.forEach((label, i) => {
    doc.font("Helvetica-Bold").fontSize(CELL_SIZE).fillColor(INK);
    if (table.columns[i].turned) {
      const foot = y + height - 5;
      doc.save();
      doc.rotate(-90, { origin: [x, foot] });
      doc.text(label, x, foot + (widths[i] - thickness) / 2, { lineBreak: false });
      doc.restore();
    } else {
      const labelHeight = doc.heightOfString(label, { width: innerWidth(widths[i]) });
      doc.text(label, x + CELL_PAD, turnedRun > 0 ? y + height - 5 - labelHeight : y + 5, {
        width: innerWidth(widths[i]),
        align: table.columns[i].align,
      });
    }
    x += widths[i];
  });

  const baseline = y + height;
  doc.moveTo(left, baseline).lineTo(x, baseline).lineWidth(1).strokeColor(PRINT_RULE).stroke();

  return baseline + 1;
}

function cellHeight(doc: PDFDocument, text: string, width: number) {
  return Math.min(doc.heightOfString(text, { width: innerWidth(width) }), MAX_CELL_HEIGHT);
}

function rowHeight(doc: PDFDocument, row: string[], widths: number[]) {
  doc.font("Helvetica").fontSize(CELL_SIZE);

  return Math.max(...row.map((text, i) => cellHeight(doc, text, widths[i]))) + 10;
}

function drawRow(
  doc: PDFDocument,
  table: PrintTable,
  row: string[],
  widths: number[],
  left: number,
  y: number,
) {
  let x = left;

  doc.font("Helvetica").fontSize(CELL_SIZE);

  row.forEach((text, i) => {
    const full = doc.heightOfString(text, { width: innerWidth(widths[i]) });

    doc.fillColor(text === EMPTY ? MUTED : INK).text(text, x + CELL_PAD, y + 5, {
      width: innerWidth(widths[i]),
      align: table.columns[i].align,
      // Only a cell over the cap is cut; half a point of slack, or PDFKit
      // drops the last line of one that fits (see gotchas).
      ...(full > MAX_CELL_HEIGHT ? { height: MAX_CELL_HEIGHT + 0.5, ellipsis: true } : {}),
    });
    x += widths[i];
  });
}

/**
 * Written last, once the page count is known. The bottom margin is dropped
 * for the write, so a footer in the gutter does not start a page of its own.
 */
function drawFooters(doc: PDFDocument, document: TableDocument) {
  const range = doc.bufferedPageRange();

  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);

    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;

    const left = doc.page.margins.left;
    const right = doc.page.width - doc.page.margins.right;
    const y = doc.page.height - bottom + 12;

    doc
      .font("Helvetica")
      .fontSize(MIN_PRINT_SIZE)
      .fillColor(MUTED)
      .text(`${document.school.name} · Printed ${formatDateTime(document.printedAt)}`, left, y, {
        width: (right - left) * 0.75,
        lineBreak: false,
        ellipsis: true,
      });

    doc.text(`Page ${i + 1} of ${range.count}`, left, y, {
      width: right - left,
      align: "right",
      lineBreak: false,
    });

    doc.page.margins.bottom = bottom;
  }
}

/** "kigali-heights-academy-staff-2026-10-27.pdf" */
export function pdfFilename(...parts: string[]) {
  const stem = parts.map((part) => slugify(part)).join("-");

  return `${stem}-${new Date().toISOString().slice(0, 10)}.pdf`;
}

/** The download response every table PDF returns: saved as a file, never cached. */
export function pdfResponse(pdf: Buffer, filename: string) {
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.byteLength),
      "Content-Disposition": `attachment; filename="${filename}"`,
      // Every download reflects the data as it stands right now.
      "Cache-Control": "no-store",
    },
  });
}

/** The logo is printed at about 48pt; this is plenty for a sharp print. */
const LOGO_PIXELS = 240;

/** Whether an export route was asked for the PDF rather than the workbook. */
export function wantsPdf(request: Request) {
  return new URL(request.url).searchParams.get("format") === "pdf";
}

/**
 * The whole PDF answer of an export route: the school's logo (left out if it
 * cannot be fetched), the tables, and the file.
 */
export async function tablePdfResponse(options: {
  school: { name: string; location: string; logoPublicId: string | null };
  title: string;
  tables: PrintTable[];
  analysis?: PrintAnalysis | null;
  filename: string;
}) {
  const { school } = options;
  const logo = school.logoPublicId ? await fetchImageAsPng(school.logoPublicId, LOGO_PIXELS) : null;

  const pdf = await buildTablePdf({
    school: { name: school.name, location: school.location },
    logo,
    title: options.title,
    tables: options.tables,
    analysis: options.analysis ?? null,
    printedAt: new Date(),
  });

  return pdfResponse(pdf, options.filename);
}
