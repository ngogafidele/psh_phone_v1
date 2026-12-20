import PDFDocument from "pdfkit";

import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";
import type { ViolationListEntry } from "@/lib/excel/discipline";
import { formatDate, formatDateTime, VIOLATION_CATEGORY_LABELS } from "@/lib/format";
import {
  MIN_PRINT_SIZE,
  PRINT_BAND,
  PRINT_INK,
  PRINT_RULE,
  PRINT_SECONDARY,
} from "@/lib/pdf/print-style";

/**
 * The school's violations as an A4 list to print or pin up (2026-10-27): each
 * one's name and description, category, points and whether it is still
 * recorded. Laid out as the student discipline report is, for one look.
 *
 * Server-only, like the other PDFs: PDFKit reaches for `fs` for its font
 * metrics.
 */

export type ViolationList = {
  school: { name: string; location: string };
  /** PNG bytes, or null to print the school's name alone. */
  logo: Buffer | null;
  /** Active first, then retired, each by name: as the page lists them. */
  violations: ViolationListEntry[];
  printedAt: Date;
};

// Inked for paper, not the screen palette: see print-style.ts.
const INK = PRINT_INK;
const MUTED = PRINT_SECONDARY;
const RULE = PRINT_RULE;
const BAND = PRINT_BAND;

const MARGIN = 40;
const LOGO_SIZE = 48;
const BODY_SIZE = 10;
const CELL_PAD = 5;
const HEADER_HEIGHT = 20;

type Column = { header: string; width: number; align?: "center" };

// 515pt between A4 portrait margins.
const COLUMNS = {
  violation: { header: "Violation", width: 290 },
  category: { header: "Category", width: 90 },
  points: { header: "Points", width: 60, align: "center" },
  status: { header: "Status", width: 75 },
} satisfies Record<string, Column>;

export function buildViolationListPdf(list: ViolationList): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margin: MARGIN,
    bufferPages: true,
    info: { Title: `Violations — ${list.school.name}`, Author: list.school.name },
  });

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;

  const y = drawHeader(doc, list, left, right);
  drawViolations(doc, list, left, right, y);
  drawFooters(doc, list);

  doc.end();

  return done;
}

function drawHeader(doc: PDFDocument, list: ViolationList, left: number, right: number) {
  const top = doc.page.margins.top;
  let textLeft = left;

  if (list.logo) {
    try {
      doc.image(list.logo, left, top, { fit: [LOGO_SIZE, LOGO_SIZE], align: "center", valign: "center" });
      textLeft = left + LOGO_SIZE + 12;
    } catch {
      // An image PDFKit cannot read: the list is still valid without it.
    }
  }

  const textWidth = right - textLeft;

  doc
    .font("Helvetica-Bold")
    .fontSize(14)
    .fillColor(INK)
    .text(list.school.name, textLeft, top + 6, { width: textWidth, height: 34, ellipsis: true });

  doc
    .font("Helvetica")
    .fontSize(MIN_PRINT_SIZE)
    .fillColor(MUTED)
    .text(list.school.location, textLeft, doc.y + 1, { width: textWidth, lineBreak: false, ellipsis: true });

  const rule = Math.max(top + LOGO_SIZE, doc.y) + 10;
  doc.moveTo(left, rule).lineTo(right, rule).lineWidth(1).strokeColor(RULE).stroke();

  doc
    .font("Helvetica-Bold")
    .fontSize(16)
    .fillColor(INK)
    .text("Violations", left, rule + 14, { width: right - left });

  const active = list.violations.filter((violation) => violation.isActive).length;
  const retired = list.violations.length - active;

  doc
    .font("Helvetica")
    .fontSize(BODY_SIZE)
    .fillColor(MUTED)
    .text(
      `${active} active${retired > 0 ? `, ${retired} retired` : ""}  ·  as of ${formatDate(list.printedAt)}`,
      left,
      doc.y + 2,
      { width: right - left },
    );

  return doc.y + 16;
}

function drawViolations(doc: PDFDocument, list: ViolationList, left: number, right: number, top: number) {
  if (list.violations.length === 0) {
    doc
      .font("Helvetica-Oblique")
      .fontSize(BODY_SIZE)
      .fillColor(MUTED)
      .text("No violations are configured.", left, top, { width: right - left });
    return;
  }

  const bottom = doc.page.height - doc.page.margins.bottom;
  let y = drawTableHeader(doc, left, top);

  list.violations.forEach((violation, index) => {
    const height = rowHeight(doc, violation);

    if (y + height > bottom) {
      doc.addPage();
      y = drawTableHeader(doc, left, doc.page.margins.top);
    }

    if (index % 2 === 1) {
      doc.rect(left, y, right - left, height).fill(BAND);
    }

    drawRow(doc, violation, left, y);
    y += height;
  });
}

function drawTableHeader(doc: PDFDocument, left: number, y: number) {
  let x = left;

  doc.font("Helvetica-Bold").fontSize(MIN_PRINT_SIZE).fillColor(INK);

  for (const column of Object.values(COLUMNS) as Column[]) {
    doc.text(column.header.toUpperCase(), x + CELL_PAD, y + 6, {
      width: column.width - CELL_PAD * 2,
      align: column.align,
      lineBreak: false,
    });
    x += column.width;
  }

  const baseline = y + HEADER_HEIGHT;
  doc.moveTo(left, baseline).lineTo(x, baseline).lineWidth(1).strokeColor(RULE).stroke();

  return baseline + 1;
}

const textWidth = (column: Column) => column.width - CELL_PAD * 2;

/** The line naming the decision a violation comes with (2026-11-28). */
const decisionLine = (violation: ViolationListEntry) =>
  violation.decisionType ? `Comes with a decision: ${violation.decisionType.name}` : null;

/** Tall enough for the name and, beneath it, its decision and description. */
function rowHeight(doc: PDFDocument, violation: ViolationListEntry) {
  const width = textWidth(COLUMNS.violation);

  doc.font("Helvetica-Bold").fontSize(BODY_SIZE);
  let height = doc.heightOfString(violation.name, { width });

  const decision = decisionLine(violation);
  if (decision) {
    doc.font("Helvetica-Bold").fontSize(MIN_PRINT_SIZE);
    height += 2 + doc.heightOfString(decision, { width });
  }

  if (violation.description) {
    doc.font("Helvetica").fontSize(MIN_PRINT_SIZE);
    height += 2 + doc.heightOfString(violation.description, { width });
  }

  return height + 12;
}

function drawRow(doc: PDFDocument, violation: ViolationListEntry, left: number, y: number) {
  const top = y + 6;
  let x = left;

  doc
    .font("Helvetica-Bold")
    .fontSize(BODY_SIZE)
    .fillColor(INK)
    .text(violation.name, x + CELL_PAD, top, { width: textWidth(COLUMNS.violation) });

  const decision = decisionLine(violation);
  if (decision) {
    doc
      .font("Helvetica-Bold")
      .fontSize(MIN_PRINT_SIZE)
      .fillColor(INK)
      .text(decision, x + CELL_PAD, doc.y + 2, { width: textWidth(COLUMNS.violation) });
  }

  if (violation.description) {
    doc
      .font("Helvetica")
      .fontSize(MIN_PRINT_SIZE)
      .fillColor(MUTED)
      .text(violation.description, x + CELL_PAD, doc.y + 2, { width: textWidth(COLUMNS.violation) });
  }

  x += COLUMNS.violation.width;

  const cell = (column: Column, value: string, font = "Helvetica", color = INK) => {
    doc
      .font(font)
      .fontSize(BODY_SIZE)
      .fillColor(color)
      .text(value, x + CELL_PAD, top, { width: textWidth(column), align: column.align });
    x += column.width;
  };

  cell(COLUMNS.category, VIOLATION_CATEGORY_LABELS[violation.category]);
  // An ASCII hyphen: PDFKit's built-in Helvetica has no U+2212 minus sign.
  cell(COLUMNS.points, `-${violation.defaultDeduction}`, "Helvetica-Bold");
  cell(COLUMNS.status, violation.isActive ? "Active" : "Retired", "Helvetica", violation.isActive ? INK : MUTED);
}

/**
 * Written last, once the page count is known; `bufferPages` keeps the earlier
 * pages open for it. The margin is dropped for the write, as in the roster,
 * so a footer in the gutter does not start a page of its own.
 */
function drawFooters(doc: PDFDocument, list: ViolationList) {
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
      .text(
        `Each student starts every term with ${DISCIPLINE_STARTING_POINTS} points. Printed ${formatDateTime(list.printedAt)}.`,
        left,
        y,
        { width: (right - left) * 0.8, lineBreak: false },
      );

    doc.text(`Page ${i + 1} of ${range.count}`, left, y, {
      width: right - left,
      align: "right",
      lineBreak: false,
    });

    doc.page.margins.bottom = bottom;
  }
}
