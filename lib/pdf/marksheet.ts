import PDFDocument from "pdfkit";

import { formatDateTime, formatNumber } from "@/lib/format";
import {
  cellKey,
  splitIntoBands,
  type Marksheet,
  type MarksheetCell,
  type MarksheetColumn,
  type MarksheetGroup,
  type MarksheetRow,
} from "@/lib/marksheet";
import { MIN_PRINT_SIZE, PRINT_BAND, PRINT_INK, PRINT_RULE, PRINT_SECONDARY } from "@/lib/pdf/print-style";

/**
 * A class's marksheet as a PDF (2026-12-15, stage 3), printed from the same
 * model as the page and the Excel (`getMarksheet`).
 *
 * Landscape, A4 when every subject fits across it, else A3. A TVET class's is
 * on the paper of its learner's report instead, A3 portrait (2026-12-17, asked
 * for by the user: "the tvet marksheet pdf should have the same size as the
 * reports. And portrait"). The header is two
 * rows, as on screen: each subject's code over its columns (CAT, exam and
 * total; a TVET module's parts and mark; or the year's term totals and
 * annual figure), each part with what it is out of. When the page cannot hold
 * every subject at the smallest print size, the subjects are cut into bands,
 * whole subjects in order, as even as possible; each band is printed in full
 * (every student, over as many pages as it takes) with the position, name,
 * total and % repeated, and says which part it is. The header repeats on
 * every page; the footer carries the class, school and "Page n of m". A TVET
 * module's heading is its name, turned to run upwards on one line that never
 * breaks (2026-12-17, "make sure the names do not break"), so it costs height,
 * not width: the heading row is as tall as the longest name.
 *
 * Server-only: PDFKit reaches for `fs` for its font metrics.
 */

export type MarksheetDocument = {
  school: { name: string; location: string };
  /** PNG bytes, or null to print the school's name alone. */
  logo: Buffer | null;
  /** "Primary 5 B marksheet". */
  title: string;
  /** Lines under the title: level, year and period; what the columns are. */
  meta: string[];
  sheet: Marksheet;
  /**
   * "report": A3 portrait, the TVET learner's report's paper; "fit": landscape
   * A4 when every subject fits across it, else A3.
   */
  paper: "report" | "fit";
  printedAt: Date;
};

const INK = PRINT_INK;
const MUTED = PRINT_SECONDARY;

const MARGIN = 28;
const LOGO_SIZE = 44;
const SIZE = MIN_PRINT_SIZE;
const PAD = 3;
const POS_WIDTH = 26;
const NAME_WIDTH = 132;
const EMPTY = "—";

/** Pages, width by height, in points: landscape A4 and A3, and A3 portrait. */
const PAGES = {
  A4: [841.89, 595.28],
  A3: [1190.55, 841.89],
  A3_PORTRAIT: [841.89, 1190.55],
} as const;

/** A cell as printed, and whether it is set in bold. */
function printed(cell: MarksheetCell, column: MarksheetColumn): { text: string; bold: boolean; muted: boolean } {
  if (cell === null) return { text: EMPTY, bold: false, muted: true };
  if (typeof cell === "number") return { text: formatNumber(cell), bold: Boolean(column.emphasis), muted: false };
  if (typeof cell === "string") return { text: cell, bold: Boolean(column.emphasis), muted: false };
  return { text: cell.text, bold: cell.tone === "danger", muted: cell.tone === "muted" };
}

const outOfText = (outOf: number | null) => (outOf === null ? "" : `/${formatNumber(outOf)}`);
const figure = (value: number | null) => (value === null ? EMPTY : formatNumber(value));
const percent = (value: number | null) => (value === null ? EMPTY : `${formatNumber(value)}%`);

type Layout = {
  /** Each group's column widths, in order. */
  columns: number[][];
  totalWidth: number;
  percentWidth: number;
};

/** Every subject has one column (marks only): the header is then one row. */
function isCompact(groups: MarksheetGroup[]) {
  return groups.every((group) => group.columns.length === 1);
}

/** Every column as wide as its widest text, the subject's code included. */
function measure(doc: PDFDocument, sheet: Marksheet): Layout {
  const width = (text: string, bold: boolean) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(SIZE);
    return doc.widthOfString(text);
  };
  const padded = (value: number) => value + PAD * 2 + 2;

  // One column a subject: the header shows the subject over its maximum, not
  // the column's own label, so that label takes no room.
  const compact = isCompact(sheet.groups);
  const columns = sheet.groups.map((group) => {
    const widths = group.columns.map((column) => {
      let widest = Math.max(
        compact ? 0 : width(column.label, Boolean(column.emphasis)),
        width(outOfText(column.outOf), false),
      );
      for (const row of sheet.rows) {
        const cell = printed(row.cells[cellKey(group, column)] ?? null, column);
        widest = Math.max(widest, width(cell.text, cell.bold));
      }
      return padded(widest);
    });

    // The code is one word: widen the group's columns evenly until it fits.
    // A turned name needs only its lines' thickness.
    const label = padded(group.turned ? turnedThickness(doc) : width(group.label, true));
    const sum = widths.reduce((total, value) => total + value, 0);
    return label > sum ? widths.map((value) => value + (label - sum) / widths.length) : widths;
  });

  let totalWidest = Math.max(width("Total", true), width(outOfText(sheet.totalOutOf), false));
  let percentWidest = width("%", true);
  for (const row of sheet.rows) {
    totalWidest = Math.max(totalWidest, width(figure(row.total), true));
    percentWidest = Math.max(percentWidest, width(percent(row.percentage), true));
  }

  return { columns, totalWidth: padded(totalWidest), percentWidth: padded(percentWidest) };
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** How wide a turned heading stands on the page: one line of bold text. */
function turnedThickness(doc: PDFDocument) {
  doc.font("Helvetica-Bold").fontSize(SIZE);
  return doc.currentLineHeight();
}

/** A turned heading's run up the page: the whole name, on one line. */
function turnedLength(doc: PDFDocument, label: string) {
  doc.font("Helvetica-Bold").fontSize(SIZE);
  return Math.ceil(doc.widthOfString(label)) + 2;
}

export function buildMarksheetPdf(document: MarksheetDocument): Promise<Buffer> {
  const { sheet } = document;

  // Measured on a throwaway document: the page size depends on the result.
  const probe = new PDFDocument({ autoFirstPage: false });
  const layout = measure(probe, sheet);
  probe.end();

  const fixed = POS_WIDTH + NAME_WIDTH + layout.totalWidth + layout.percentWidth;
  const groupWidths = layout.columns.map(sum);
  const fitsA4 = fixed + sum(groupWidths) <= PAGES.A4[0] - MARGIN * 2;
  const [pageWidth, pageHeight] =
    document.paper === "report" ? PAGES.A3_PORTRAIT : fitsA4 ? PAGES.A4 : PAGES.A3;
  const available = pageWidth - MARGIN * 2;
  const bands = splitIntoBands(groupWidths, available - fixed);

  const doc = new PDFDocument({
    size: [pageWidth, pageHeight],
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

  const left = MARGIN;
  let y = drawLetterhead(doc, document, left, left + available);

  bands.forEach((band, index) => {
    if (index > 0) {
      doc.addPage();
      y = doc.page.margins.top;
    }

    const groups = band.map((groupIndex) => sheet.groups[groupIndex]);
    // Each column as wide as its figures: stretched to fill the page, a few
    // marks-only columns left wide gaps (the user, 2026-12-15).
    const widths = band.map((groupIndex) => layout.columns[groupIndex]);

    const caption =
      bands.length > 1
        ? `Part ${index + 1} of ${bands.length}: ${groups[0].label} to ${groups[groups.length - 1].label}`
        : null;

    y = drawBand(doc, { sheet, groups, widths, layout, left, top: y, caption });
  });

  drawFooters(doc, document);
  doc.end();

  return done;
}

function drawLetterhead(doc: PDFDocument, document: MarksheetDocument, left: number, right: number) {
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
    .fontSize(SIZE)
    .fillColor(MUTED)
    .text(document.school.location, textLeft, doc.y + 2, { width: textWidth, lineBreak: false, ellipsis: true });

  const rule = Math.max(top + LOGO_SIZE, doc.y) + 8;
  doc.moveTo(left, rule).lineTo(right, rule).lineWidth(1).strokeColor(PRINT_RULE).stroke();

  doc
    .font("Helvetica-Bold")
    .fontSize(16)
    .fillColor(INK)
    .text(document.title, left, rule + 10, { width: right - left });

  doc.font("Helvetica").fontSize(SIZE).fillColor(MUTED);
  for (const line of document.meta) {
    doc.text(line, left, doc.y + 2, { width: right - left });
  }

  return doc.y + 8;
}

type BandOptions = {
  sheet: Marksheet;
  groups: MarksheetGroup[];
  widths: number[][];
  layout: Layout;
  left: number;
  top: number;
  caption: string | null;
};

/** One band: its caption, then every student, the header repeated on each page. */
function drawBand(doc: PDFDocument, options: BandOptions) {
  const { sheet, groups, widths, layout, left, caption } = options;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  let y = options.top;

  if (caption) {
    doc.font("Helvetica-Bold").fontSize(SIZE).fillColor(INK).text(caption, left, y, { lineBreak: false });
    // With lineBreak off, PDFKit leaves doc.y where it was: step past the line.
    y += doc.currentLineHeight() + 6;
  }

  y = drawHeader(doc, groups, widths, layout, sheet.totalOutOf, left, y);

  sheet.rows.forEach((row, index) => {
    const height = rowHeight(doc, row);
    if (y + height > bottom()) {
      doc.addPage();
      y = drawHeader(doc, groups, widths, layout, sheet.totalOutOf, left, doc.page.margins.top);
    }
    drawRow(doc, { row, index, groups, widths, layout, left, y, height });
    y += height;
  });

  return y + 8;
}

const tableWidth = (widths: number[][], layout: Layout) =>
  POS_WIDTH + NAME_WIDTH + sum(widths.map(sum)) + layout.totalWidth + layout.percentWidth;

function lineHeight(doc: PDFDocument) {
  doc.font("Helvetica").fontSize(SIZE);
  return doc.currentLineHeight();
}

function drawHeader(
  doc: PDFDocument,
  groups: MarksheetGroup[],
  widths: number[][],
  layout: Layout,
  totalOutOf: number,
  left: number,
  top: number,
) {
  const line = lineHeight(doc);

  doc.font("Helvetica-Bold").fontSize(SIZE);
  const groupRow =
    Math.max(
      line,
      ...groups.map((group, i) =>
        group.turned
          ? turnedLength(doc, group.label)
          : doc.heightOfString(group.label, { width: sum(widths[i]) - PAD * 2 }),
      ),
    ) + 8;
  const compact = isCompact(groups);
  // Marks only: the subject over its maximum, one row; else a row of parts.
  // A turned name runs down to the foot of its row: its maximum goes below it.
  const partRow = compact ? line + (groups.some((group) => group.turned) ? 6 : 0) : line * 2 + 8;
  const bottom = top + groupRow + partRow;
  const right = left + tableWidth(widths, layout);

  // Pos. and Student span both rows, at their foot.
  const foot = bottom - line - 4;
  doc.fillColor(INK).text("Pos.", left + PAD, foot, { width: POS_WIDTH - PAD * 2, align: "right", lineBreak: false });
  doc.text("Student", left + POS_WIDTH + PAD, foot, { width: NAME_WIDTH - PAD * 2, lineBreak: false });

  let x = left + POS_WIDTH + NAME_WIDTH;
  groups.forEach((group, i) => {
    const groupWidth = sum(widths[i]);
    doc.moveTo(x, top).lineTo(x, bottom).lineWidth(0.5).strokeColor(PRINT_RULE).stroke();

    if (group.turned) {
      // Turned to run upwards from the foot of the heading row, centred
      // across the group, on one line.
      const thickness = turnedThickness(doc);
      doc.save();
      doc.rotate(-90, { origin: [x, top + groupRow] });
      doc
        .font("Helvetica-Bold")
        .fillColor(INK)
        .text(group.label, x + 4, top + groupRow + (groupWidth - thickness) / 2, { lineBreak: false });
      doc.restore();
    }

    if (compact) {
      const column = group.columns[0];
      if (!group.turned) {
        doc
          .font("Helvetica-Bold")
          .fillColor(INK)
          .text(group.label, x + PAD, top + 4, { width: groupWidth - PAD * 2, align: "right" });
      }
      if (column.outOf !== null) {
        doc
          .font("Helvetica")
          .fillColor(MUTED)
          .text(outOfText(column.outOf), x + PAD, foot, { width: groupWidth - PAD * 2, align: "right", lineBreak: false });
      }
      x += groupWidth;
      return;
    }

    if (!group.turned) {
      doc
        .font("Helvetica-Bold")
        .fillColor(INK)
        .text(group.label, x + PAD, top + 4, { width: groupWidth - PAD * 2, align: "center" });
    }
    doc
      .moveTo(x + 2, top + groupRow - 2)
      .lineTo(x + groupWidth - 2, top + groupRow - 2)
      .lineWidth(0.5)
      .strokeColor(PRINT_RULE)
      .stroke();

    let columnX = x;
    group.columns.forEach((column, j) => {
      const width = widths[i][j];
      doc
        .font(column.emphasis ? "Helvetica-Bold" : "Helvetica")
        .fillColor(column.emphasis ? INK : MUTED)
        .text(column.label, columnX + PAD, top + groupRow + 4, { width: width - PAD * 2, align: "right", lineBreak: false });
      if (column.outOf !== null) {
        doc
          .font("Helvetica")
          .fillColor(MUTED)
          .text(outOfText(column.outOf), columnX + PAD, top + groupRow + 4 + line, {
            width: width - PAD * 2,
            align: "right",
            lineBreak: false,
          });
      }
      columnX += width;
    });
    x += groupWidth;
  });

  doc.moveTo(x, top).lineTo(x, bottom).lineWidth(0.5).strokeColor(PRINT_RULE).stroke();
  doc
    .font("Helvetica-Bold")
    .fillColor(INK)
    .text("Total", x + PAD, foot - line, { width: layout.totalWidth - PAD * 2, align: "right", lineBreak: false });
  doc
    .font("Helvetica")
    .fillColor(MUTED)
    .text(outOfText(totalOutOf), x + PAD, foot, { width: layout.totalWidth - PAD * 2, align: "right", lineBreak: false });
  x += layout.totalWidth;
  doc
    .font("Helvetica-Bold")
    .fillColor(INK)
    .text("%", x + PAD, foot, { width: layout.percentWidth - PAD * 2, align: "right", lineBreak: false });

  doc.moveTo(left, bottom).lineTo(right, bottom).lineWidth(1).strokeColor(PRINT_RULE).stroke();
  return bottom + 1;
}

function rowHeight(doc: PDFDocument, row: MarksheetRow) {
  doc.font("Helvetica-Bold").fontSize(SIZE);
  const name = doc.heightOfString(row.name, { width: NAME_WIDTH - PAD * 2 });
  return name + lineHeight(doc) + 8;
}

function drawRow(
  doc: PDFDocument,
  options: {
    row: MarksheetRow;
    index: number;
    groups: MarksheetGroup[];
    widths: number[][];
    layout: Layout;
    left: number;
    y: number;
    height: number;
  },
) {
  const { row, index, groups, widths, layout, left, y, height } = options;
  const top = y + 4;

  if (index % 2 === 1) {
    doc.rect(left, y, tableWidth(widths, layout), height).fill(PRINT_BAND);
  }

  doc
    .font("Helvetica-Bold")
    .fontSize(SIZE)
    .fillColor(row.position === null ? MUTED : INK)
    .text(row.position === null ? EMPTY : String(row.position), left + PAD, top, {
      width: POS_WIDTH - PAD * 2,
      align: "right",
      lineBreak: false,
    });

  const nameLeft = left + POS_WIDTH + PAD;
  doc.fillColor(INK).text(row.name, nameLeft, top, { width: NAME_WIDTH - PAD * 2 });
  doc
    .font("Helvetica")
    .fillColor(MUTED)
    .text(row.studentNumber, nameLeft, doc.y, { width: NAME_WIDTH - PAD * 2, lineBreak: false, ellipsis: true });

  let x = left + POS_WIDTH + NAME_WIDTH;
  groups.forEach((group, i) => {
    doc.moveTo(x, y).lineTo(x, y + height).lineWidth(0.5).strokeColor(PRINT_RULE).stroke();
    group.columns.forEach((column, j) => {
      const width = widths[i][j];
      const cell = printed(row.cells[cellKey(group, column)] ?? null, column);
      doc
        .font(cell.bold ? "Helvetica-Bold" : "Helvetica")
        .fillColor(cell.muted ? MUTED : INK)
        .text(cell.text, x + PAD, top, { width: width - PAD * 2, align: "right", lineBreak: false });
      x += width;
    });
  });

  doc.moveTo(x, y).lineTo(x, y + height).lineWidth(0.5).strokeColor(PRINT_RULE).stroke();
  doc
    .font("Helvetica-Bold")
    .fillColor(row.total === null ? MUTED : INK)
    .text(figure(row.total), x + PAD, top, { width: layout.totalWidth - PAD * 2, align: "right", lineBreak: false });
  x += layout.totalWidth;
  doc
    .fillColor(row.percentage === null ? MUTED : INK)
    .text(percent(row.percentage), x + PAD, top, {
      width: layout.percentWidth - PAD * 2,
      align: "right",
      lineBreak: false,
    });
}

/**
 * Written last, once the page count is known. The bottom margin is dropped
 * for the write, so a footer in the gutter does not start a page of its own.
 */
function drawFooters(doc: PDFDocument, document: MarksheetDocument) {
  const range = doc.bufferedPageRange();

  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);

    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;

    const left = doc.page.margins.left;
    const right = doc.page.width - doc.page.margins.right;
    const y = doc.page.height - bottom + 10;

    doc
      .font("Helvetica")
      .fontSize(SIZE)
      .fillColor(MUTED)
      .text(
        `${document.title} · ${document.school.name} · Printed ${formatDateTime(document.printedAt)}`,
        left,
        y,
        { width: (right - left) * 0.75, lineBreak: false, ellipsis: true },
      );
    doc.text(`Page ${i + 1} of ${range.count}`, left, y, { width: right - left, align: "right", lineBreak: false });

    doc.page.margins.bottom = bottom;
  }
}
