import PDFDocument from "pdfkit";

import { formatDate, GENDER_LABELS, STUDENT_STATUS_LABELS } from "@/lib/format";
import {
  MIN_PRINT_SIZE,
  PRINT_BAND,
  PRINT_INK,
  PRINT_RULE,
  PRINT_SECONDARY,
  PRINT_WARNING,
} from "@/lib/pdf/print-style";
import {
  ROSTER_EXPORT_LIMIT,
  type RosterStudent,
} from "@/lib/queries/students";

/**
 * The student roster as a PDF.
 *
 * Server-only: PDFKit reaches for `fs` to load its font metrics, so this must
 * never be pulled into a client bundle. It is kept out of the route handler so
 * the layout arithmetic can be exercised without standing up a request.
 *
 * The document is built in memory and returned as one Buffer rather than
 * streamed. A roster is bounded (see ROSTER_EXPORT_LIMIT) and the whole point
 * is a file the browser saves, so back-pressure buys nothing, and a Buffer lets
 * the response carry a Content-Length.
 */

export type RosterPdfOptions = {
  schoolName: string;
  /** "Student Roster" school-wide, "Class Roster" for one class. */
  documentTitle: string;
  /** Names the scope when it is narrower than the school, e.g. "Senior 6 A". */
  subtitle?: string | null;
  academicYearName: string | null;
  termName: string | null;
  /** Human-readable description of the filters, when any are applied. */
  filterSummary: string | null;
  total: number;
  truncated: boolean;
  generatedAt: Date;
  /**
   * Whether to carry the enrolment column. Dropped on a class roster, where it
   * would repeat the same class on every row; the heading says it once.
   */
  showEnrolment?: boolean;
};

type Column = {
  key: keyof RosterStudent | "index";
  header: string;
  width: number;
  value: (student: RosterStudent, index: number) => string;
};

const ENROLMENT_COLUMN: Column = {
  key: "className",
  header: "Enrolment",
  width: 96,
  value: (s) => s.className ?? "Not enrolled",
};

/**
 * The enrolment column is spliced in rather than always present, so dropping it
 * on a class roster reclaims its width instead of leaving a gap.
 */
function columnsFor(showEnrolment: boolean): Column[] {
  return [
    { key: "index", header: "#", width: 26, value: (_s, i) => String(i + 1) },
    {
      key: "studentNumber",
      header: "Student ID",
      width: 108,
      value: (s) => s.studentNumber,
    },
    {
      key: "name",
      header: "Name",
      width: showEnrolment ? 164 : 216,
      value: (s) => s.name,
    },
    ...(showEnrolment ? [ENROLMENT_COLUMN] : []),
    {
      key: "gender",
      header: "Gender",
      width: 58,
      value: (s) => (s.gender ? GENDER_LABELS[s.gender] : "—"),
    },
    {
      key: "parent1Phone",
      header: "Parent 1 phone",
      // The header, set bold in capitals, needs 78pt plus the cell's padding.
      width: 88,
      value: (s) => s.parent1Phone?.trim() || "—",
    },
    {
      key: "status",
      header: "Status",
      width: 72,
      value: (s) => STUDENT_STATUS_LABELS[s.status],
    },
  ];
}

const ROW_HEIGHT = 20;
const HEADER_HEIGHT = 22;

// Inked for paper, not the screen palette: see print-style.ts.
const INK = PRINT_INK;
const MUTED = PRINT_SECONDARY;
const RULE = PRINT_RULE;
const BAND = PRINT_BAND;

const BODY_SIZE = 10;

export function buildStudentRosterPdf(
  students: RosterStudent[],
  options: RosterPdfOptions,
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margin: 36,
    bufferPages: true,
    info: {
      Title: `${options.schoolName} — ${options.documentTitle}`,
      Author: options.schoolName,
    },
  });

  const columns = columnsFor(options.showEnrolment ?? true);

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const bottom = doc.page.height - doc.page.margins.bottom;

  drawTitle(doc, options, left, right);

  let y = doc.y + 6;
  y = drawTableHeader(doc, columns, left, y);

  students.forEach((student, index) => {
    if (y + ROW_HEIGHT > bottom - 24) {
      doc.addPage();
      y = doc.page.margins.top;
      y = drawTableHeader(doc, columns, left, y);
    }

    drawRow(doc, columns, student, index, left, y);
    y += ROW_HEIGHT;
  });

  if (students.length === 0) {
    doc
      .font("Helvetica-Oblique")
      .fontSize(10)
      .fillColor(MUTED)
      .text("No students match these filters.", left, y + 10);
  }

  drawFooters(doc, options);

  doc.end();

  return done;
}

function drawTitle(
  doc: PDFDocument,
  options: RosterPdfOptions,
  left: number,
  right: number,
) {
  doc
    .font("Helvetica-Bold")
    .fontSize(16)
    .fillColor(INK)
    .text(options.schoolName, left, doc.page.margins.top);

  doc
    .font("Helvetica")
    .fontSize(11)
    .fillColor(INK)
    .text(
      options.subtitle
        ? `${options.subtitle} — ${options.documentTitle}`
        : options.documentTitle,
    );

  const context = [
    options.academicYearName
      ? `Academic year ${options.academicYearName}`
      : null,
    options.termName,
    `${options.total} ${options.total === 1 ? "student" : "students"}`,
  ]
    .filter(Boolean)
    .join("  ·  ");

  doc.fontSize(BODY_SIZE).fillColor(MUTED).text(context);

  if (options.filterSummary) {
    doc.text(`Filtered by ${options.filterSummary}`);
  }

  if (options.truncated) {
    doc
      .fillColor(PRINT_WARNING)
      .text(
        `Truncated: ${options.total} students match, and this document lists the first ${ROSTER_EXPORT_LIMIT}.`,
      );
  }

  doc.moveDown(0.5);

  const rule = doc.y;
  doc
    .moveTo(left, rule)
    .lineTo(right, rule)
    .lineWidth(1)
    .strokeColor(RULE)
    .stroke();

  doc.y = rule + 8;
}

function drawTableHeader(
  doc: PDFDocument,
  columns: Column[],
  left: number,
  y: number,
) {
  let x = left;

  doc.font("Helvetica-Bold").fontSize(MIN_PRINT_SIZE).fillColor(INK);

  for (const column of columns) {
    doc.text(column.header.toUpperCase(), x + 4, y + 6, {
      width: column.width - 8,
      lineBreak: false,
      ellipsis: true,
    });
    x += column.width;
  }

  const baseline = y + HEADER_HEIGHT;

  doc
    .moveTo(left, baseline)
    .lineTo(x, baseline)
    .lineWidth(1)
    .strokeColor(RULE)
    .stroke();

  return baseline + 2;
}

function drawRow(
  doc: PDFDocument,
  columns: Column[],
  student: RosterStudent,
  index: number,
  left: number,
  y: number,
) {
  const width = columns.reduce((sum, column) => sum + column.width, 0);

  // Zebra banding: at this density an unbroken grid is hard to read across.
  if (index % 2 === 1) {
    doc.rect(left, y, width, ROW_HEIGHT).fill(BAND);
  }

  let x = left;

  doc.font("Helvetica").fontSize(BODY_SIZE).fillColor(INK);

  for (const column of columns) {
    doc.text(column.value(student, index), x + 4, y + 6, {
      width: column.width - 8,
      lineBreak: false,
      ellipsis: true,
    });
    x += column.width;
  }
}

/**
 * Page numbers are written last, because "Page 1 of N" cannot be known until
 * every row has been laid out. `bufferPages` is what keeps the earlier pages
 * open for this second pass.
 */
function drawFooters(doc: PDFDocument, options: RosterPdfOptions) {
  const range = doc.bufferedPageRange();

  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);

    // Text written below the bottom margin makes PDFKit start a fresh page —
    // which then needs a footer of its own, and so on. Dropping the margin for
    // the duration of the write lets the footer sit in the gutter instead.
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;

    const left = doc.page.margins.left;
    const right = doc.page.width - doc.page.margins.right;
    const y = doc.page.height - bottom + 6;

    doc
      .font("Helvetica")
      .fontSize(MIN_PRINT_SIZE)
      .fillColor(MUTED)
      .text(
        `Generated ${formatDate(options.generatedAt)} · ${options.schoolName}`,
        left,
        y,
        { width: (right - left) / 2, lineBreak: false },
      );

    doc.text(`Page ${i + 1} of ${range.count}`, left, y, {
      width: right - left,
      align: "right",
      lineBreak: false,
    });

    doc.page.margins.bottom = bottom;
  }
}
