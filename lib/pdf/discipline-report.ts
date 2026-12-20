import PDFDocument from "pdfkit";

import { formatDate, formatDateTime, VIOLATION_CATEGORY_LABELS } from "@/lib/format";
import { SchoolCategory, type ViolationCategory } from "@/lib/generated/prisma/enums";
import { wordingFor, type Wording } from "@/lib/wording";
import {
  MIN_PRINT_SIZE,
  PRINT_BAND,
  PRINT_INK,
  PRINT_RULE,
  PRINT_SECONDARY,
} from "@/lib/pdf/print-style";

/**
 * One student's discipline for one term, as a short A4 report a school can
 * print or hand to a parent.
 *
 * Server-only, like the other PDFs: PDFKit reaches for `fs` for its font
 * metrics. Every figure is read from the records as recorded — each record's
 * own `pointsDeducted`, never the violation's current deduction.
 */

export type DisciplineReport = {
  school: { name: string; location: string };
  /** PNG bytes, or null to print the school's name alone. */
  logo: Buffer | null;
  /** The school's words; General Education's when not given. */
  wording?: Wording;
  student: { name: string; studentNumber: string; className: string | null };
  term: { name: string; academicYearName: string; startDate: Date; endDate: Date };
  points: { startingPoints: number; deducted: number; current: number };
  /** Oldest first. */
  records: {
    occurredAt: Date;
    violation: string;
    category: ViolationCategory;
    pointsDeducted: number;
    recordedBy: string;
    notes: string | null;
  }[];
  /** The school's red line now, or null when it has none (2026-11-28). */
  redLine: number | null;
  /** Decisions standing for this term, oldest first (2026-11-28). */
  decisions: {
    decidedAt: Date;
    decision: string;
    expelled: boolean;
    startsOn: Date | null;
    endsOn: Date | null;
    pointsAtDecision: number;
    /** Null for one taken for a violation while the school had no red line. */
    redLineAtDecision: number | null;
    /** The violation it answers, e.g. "Theft on 3 Dec 2026" (2026-11-28). */
    forViolation: string | null;
    decidedBy: string;
    notes: string | null;
  }[];
  printedAt: Date;
};

// Inked for paper, not the screen palette: see print-style.ts.
const INK = PRINT_INK;
const MUTED = PRINT_SECONDARY;
const RULE = PRINT_RULE;
const BAND = PRINT_BAND;

const MARGIN = 40;
const LOGO_SIZE = 48;
const LABEL_WIDTH = 78;
const BODY_SIZE = 10;
const CELL_PAD = 5;
const HEADER_HEIGHT = 20;

type Column = { header: string; width: number; align?: "center" };

// 515pt between A4 portrait margins.
const COLUMNS = {
  date: { header: "Date", width: 72 },
  violation: { header: "Violation", width: 171 },
  category: { header: "Category", width: 78 },
  points: { header: "Points", width: 54, align: "center" },
  recordedBy: { header: "Recorded by", width: 140 },
} satisfies Record<string, Column>;

export function buildDisciplineReportPdf(report: DisciplineReport): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margin: MARGIN,
    bufferPages: true,
    info: {
      Title: `Discipline report — ${report.student.name} — ${report.term.name} ${report.term.academicYearName}`,
      Author: report.school.name,
    },
  });

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;

  let y = drawHeader(doc, report, left, right);
  y = drawDetails(doc, report, left, right, y);
  y = drawSummary(doc, report, left, right, y);
  y = drawRecords(doc, report, left, right, y);
  drawDecisions(doc, report, left, right, y);
  drawFooters(doc, report);

  doc.end();

  return done;
}

function drawHeader(doc: PDFDocument, report: DisciplineReport, left: number, right: number) {
  const top = doc.page.margins.top;
  let textLeft = left;

  if (report.logo) {
    try {
      doc.image(report.logo, left, top, {
        fit: [LOGO_SIZE, LOGO_SIZE],
        align: "center",
        valign: "center",
      });
      textLeft = left + LOGO_SIZE + 12;
    } catch {
      // An image PDFKit cannot read: the report is still valid without it.
    }
  }

  const textWidth = right - textLeft;

  doc
    .font("Helvetica-Bold")
    .fontSize(14)
    .fillColor(INK)
    .text(report.school.name, textLeft, top + 6, {
      width: textWidth,
      height: 34,
      ellipsis: true,
    });

  doc
    .font("Helvetica")
    .fontSize(MIN_PRINT_SIZE)
    .fillColor(MUTED)
    .text(report.school.location, textLeft, doc.y + 1, {
      width: textWidth,
      lineBreak: false,
      ellipsis: true,
    });

  const rule = Math.max(top + LOGO_SIZE, doc.y) + 10;
  doc.moveTo(left, rule).lineTo(right, rule).lineWidth(1).strokeColor(RULE).stroke();

  doc
    .font("Helvetica-Bold")
    .fontSize(16)
    .fillColor(INK)
    .text("Discipline report", left, rule + 14, { width: right - left });

  const { term } = report;
  doc
    .font("Helvetica")
    .fontSize(BODY_SIZE)
    .fillColor(MUTED)
    .text(
      `${term.name}, ${term.academicYearName}  ·  ${formatDate(term.startDate)} – ${formatDate(term.endDate)}`,
      left,
      doc.y + 2,
      { width: right - left },
    );

  return doc.y + 14;
}

function drawDetails(
  doc: PDFDocument,
  report: DisciplineReport,
  left: number,
  right: number,
  top: number,
) {
  const rows = [
    { label: "Student", value: report.student.name, bold: true },
    { label: "Student ID", value: report.student.studentNumber },
    {
      label: (report.wording ?? wordingFor({ category: SchoolCategory.GENERAL_EDUCATION })).Class,
      value: report.student.className ?? "Not enrolled",
    },
  ];

  let y = top;

  for (const row of rows) {
    doc
      .font("Helvetica-Bold")
      .fontSize(9.5)
      .fillColor(MUTED)
      .text(row.label, left, y + 1, { width: LABEL_WIDTH - 8, lineBreak: false });

    doc
      .font(row.bold ? "Helvetica-Bold" : "Helvetica")
      .fontSize(10.5)
      .fillColor(INK)
      .text(row.value, left + LABEL_WIDTH, y, {
        width: right - left - LABEL_WIDTH,
        lineBreak: false,
        ellipsis: true,
      });

    y += 18;
  }

  return y + 8;
}

/** Three boxes: what every student starts with, what was taken, what is left. */
function drawSummary(
  doc: PDFDocument,
  report: DisciplineReport,
  left: number,
  right: number,
  top: number,
) {
  const { points } = report;
  const boxes = [
    { label: "Starting points", value: String(points.startingPoints) },
    { label: "Points deducted", value: String(points.deducted) },
    { label: "Points remaining", value: `${points.current} / ${points.startingPoints}` },
  ];

  const gap = 12;
  const width = (right - left - gap * (boxes.length - 1)) / boxes.length;
  const height = 52;

  boxes.forEach((box, index) => {
    const x = left + index * (width + gap);

    doc.rect(x, top, width, height).lineWidth(1).strokeColor(RULE).stroke();

    doc
      .font("Helvetica-Bold")
      .fontSize(MIN_PRINT_SIZE)
      .fillColor(MUTED)
      .text(box.label.toUpperCase(), x + 10, top + 9, { width: width - 20, lineBreak: false });

    doc
      .font("Helvetica-Bold")
      .fontSize(18)
      .fillColor(INK)
      .text(box.value, x + 10, top + 23, { width: width - 20, lineBreak: false });
  });

  const count = report.records.length;

  doc
    .font("Helvetica")
    .fontSize(BODY_SIZE)
    .fillColor(INK)
    .text(
      `${count} ${count === 1 ? "violation" : "violations"} recorded in ${report.term.name}.${
        report.redLine !== null ? ` The school's red line is ${report.redLine} points.` : ""
      }`,
      left,
      top + height + 10,
      { width: right - left },
    );

  return doc.y + 16;
}

function drawRecords(
  doc: PDFDocument,
  report: DisciplineReport,
  left: number,
  right: number,
  top: number,
) {
  doc
    .font("Helvetica-Bold")
    .fontSize(12)
    .fillColor(INK)
    .text("Violations", left, top, { width: right - left });

  let y = doc.y + 6;

  if (report.records.length === 0) {
    doc
      .font("Helvetica-Oblique")
      .fontSize(BODY_SIZE)
      .fillColor(MUTED)
      .text("No violations were recorded in this term.", left, y, { width: right - left });
    return doc.y;
  }

  const bottom = doc.page.height - doc.page.margins.bottom;
  y = drawTableHeader(doc, left, y);

  report.records.forEach((record, index) => {
    const height = rowHeight(doc, record);

    if (y + height > bottom) {
      doc.addPage();
      y = drawTableHeader(doc, left, doc.page.margins.top);
    }

    if (index % 2 === 1) {
      doc.rect(left, y, right - left, height).fill(BAND);
    }

    drawRow(doc, record, left, y);
    y += height;
  });

  return y;
}

/**
 * The decisions taken below the red line this term (2026-11-28), each a
 * short block: what and when, then its dates, the points it was taken at and
 * who decided, then its notes. Each block is measured first and moved to a
 * new page whole, never written past the bottom margin.
 */
function drawDecisions(
  doc: PDFDocument,
  report: DisciplineReport,
  left: number,
  right: number,
  top: number,
) {
  if (report.decisions.length === 0) {
    return;
  }

  const width = right - left;
  const bottom = doc.page.height - doc.page.margins.bottom;
  let y = top + 18;

  const lines = (decision: DisciplineReport["decisions"][number]) => ({
    title: `${formatDate(decision.decidedAt)}  ·  ${decision.decision}${
      decision.expelled ? " (expelled the student)" : ""
    }`,
    detail: [
      decision.startsOn && decision.endsOn
        ? `${formatDate(decision.startsOn)} - ${formatDate(decision.endsOn)}`
        : null,
      decision.forViolation ? `For ${decision.forViolation}` : null,
      decision.forViolation || decision.redLineAtDecision === null
        ? `Taken at ${decision.pointsAtDecision} / ${report.points.startingPoints} points`
        : `Taken at ${decision.pointsAtDecision} / ${report.points.startingPoints} points, under the red line of ${decision.redLineAtDecision}`,
      `Decided by ${decision.decidedBy}`,
    ]
      .filter(Boolean)
      .join("  ·  "),
  });

  const heightOf = (decision: DisciplineReport["decisions"][number]) => {
    const { title, detail } = lines(decision);
    doc.font("Helvetica-Bold").fontSize(BODY_SIZE);
    let height = doc.heightOfString(title, { width });
    doc.font("Helvetica").fontSize(MIN_PRINT_SIZE);
    height += 2 + doc.heightOfString(detail, { width });
    if (decision.notes) height += 2 + doc.heightOfString(decision.notes, { width });
    return height + 10;
  };

  // The heading stays with the first decision.
  doc.font("Helvetica-Bold").fontSize(12);
  const headingHeight = doc.heightOfString("Decisions", { width }) + 6;

  if (y + headingHeight + heightOf(report.decisions[0]!) > bottom) {
    doc.addPage();
    y = doc.page.margins.top;
  }

  doc.font("Helvetica-Bold").fontSize(12).fillColor(INK).text("Decisions", left, y, { width });
  y = doc.y + 6;

  for (const decision of report.decisions) {
    const height = heightOf(decision);

    if (y + height > bottom) {
      doc.addPage();
      y = doc.page.margins.top;
    }

    const { title, detail } = lines(decision);
    doc.moveTo(left, y).lineTo(right, y).lineWidth(0.5).strokeColor(RULE).stroke();
    doc.font("Helvetica-Bold").fontSize(BODY_SIZE).fillColor(INK).text(title, left, y + 5, { width });
    doc.font("Helvetica").fontSize(MIN_PRINT_SIZE).fillColor(INK).text(detail, left, doc.y + 2, { width });

    if (decision.notes) {
      doc.fillColor(MUTED).text(decision.notes, left, doc.y + 2, { width });
    }

    y += height;
  }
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

/** Tall enough for the violation's name and, beneath it, its notes. */
function rowHeight(doc: PDFDocument, record: DisciplineReport["records"][number]) {
  const width = textWidth(COLUMNS.violation);

  doc.font("Helvetica-Bold").fontSize(BODY_SIZE);
  let height = doc.heightOfString(record.violation, { width });

  if (record.notes) {
    doc.font("Helvetica").fontSize(MIN_PRINT_SIZE);
    height += 2 + doc.heightOfString(record.notes, { width });
  }

  doc.font("Helvetica").fontSize(BODY_SIZE);
  height = Math.max(height, doc.heightOfString(record.recordedBy, { width: textWidth(COLUMNS.recordedBy) }));

  return height + 12;
}

function drawRow(
  doc: PDFDocument,
  record: DisciplineReport["records"][number],
  left: number,
  y: number,
) {
  const top = y + 6;
  let x = left;

  const cell = (column: Column, value: string, font = "Helvetica") => {
    doc
      .font(font)
      .fontSize(BODY_SIZE)
      .fillColor(INK)
      .text(value, x + CELL_PAD, top, { width: textWidth(column), align: column.align });
    x += column.width;
  };

  cell(COLUMNS.date, formatDate(record.occurredAt));

  doc
    .font("Helvetica-Bold")
    .fontSize(BODY_SIZE)
    .fillColor(INK)
    .text(record.violation, x + CELL_PAD, top, { width: textWidth(COLUMNS.violation) });

  if (record.notes) {
    doc
      .font("Helvetica")
      .fontSize(MIN_PRINT_SIZE)
      .fillColor(MUTED)
      .text(record.notes, x + CELL_PAD, doc.y + 2, { width: textWidth(COLUMNS.violation) });
  }

  x += COLUMNS.violation.width;

  cell(COLUMNS.category, VIOLATION_CATEGORY_LABELS[record.category]);
  // An ASCII hyphen: PDFKit's built-in Helvetica has no U+2212 minus sign and
  // prints it as a stray quotation mark. A record lowered to 0 shows plain 0.
  cell(
    COLUMNS.points,
    record.pointsDeducted > 0 ? `-${record.pointsDeducted}` : "0",
    "Helvetica-Bold",
  );
  cell(COLUMNS.recordedBy, record.recordedBy);
}

/**
 * Written last, once the page count is known; `bufferPages` keeps the earlier
 * pages open for it. The margin is dropped for the write, as in the roster,
 * so a footer in the gutter does not start a page of its own.
 */
function drawFooters(doc: PDFDocument, report: DisciplineReport) {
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
        `Every student starts each term with ${report.points.startingPoints} points. Printed ${formatDateTime(report.printedAt)}.`,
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
