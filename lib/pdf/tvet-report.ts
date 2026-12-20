import PDFDocument from "pdfkit";

import { formatNumericKigaliDate } from "@/lib/format";
import { TVET_KINDS } from "@/lib/marks";
import { MIN_PRINT_SIZE, PRINT_INK, PRINT_SECONDARY, PRINT_WARNING } from "@/lib/pdf/print-style";
import { figure, openOnce, type ReportCardsDocument } from "@/lib/pdf/report-card";
import { DELIBERATION_LABELS, DELIBERATIONS, type CardNotes } from "@/lib/report-cards";
import {
  qualificationTitle,
  rtqfLevel,
  suggestedManagerComment,
  type TvetPart,
  type TvetReport,
  type TvetReportModule,
} from "@/lib/tvet-report";

/**
 * The learner's assessment report for a TVET level, as a PDF (TVET Studies
 * stage 3, redrawn 2026-12-09). At the user's choice it follows the layout of
 * the TVET school report they shared (an exception to using reference
 * documents for content only): a header of the country, school and learner;
 * the qualification, trade and sector; one table with every term of the year
 * side by side (formative, integrated, comprehensive and the term's mark) and
 * the year (annual average, %, re-assessment, decision), the behaviour row on
 * top and the totals, percentages, positions and the trainer's comments
 * below; the key; and the deliberation, ticked, with the School Manager.
 *
 * Every report shows the whole year: terms not reached yet are blank, and the
 * annual figures are the year so far ("progressive"), over the report's terms.
 * Every figure comes from `buildTvetReports`; this file only draws. Text is
 * 10pt, and never below MIN_PRINT_SIZE except in the module table, which takes the largest
 * size from 10pt down to 7pt that keeps the report on one page (the school's
 * choice, 2026-12-10). Only past 7pt does the table continue on a second page,
 * its column titles repeated.
 *
 * The page is A3 portrait, the sample's own size (842 × 1191 pt, read from the
 * file; the school's choice, 2026-12-10; A4 landscape was tried and dropped,
 * being too short), laid out on A3 itself at the sample's text sizes: an A4
 * layout scaled up to A3 made the letters too large (the school, 2026-12-10).
 *
 * Server-only: PDFKit reaches for `fs` to load its font metrics.
 */

export type TvetReportsDocument = Pick<ReportCardsDocument, "school" | "logo" | "emblem" | "academicYearName" | "printedAt"> & {
  /** The level's name, e.g. "L4 SWD A". */
  className: string;
  /** Its RTQF level, e.g. "Level 4". */
  level: string;
  trade: { name: string; sector: string } | null;
  /** The School Manager's name, printed under the signature line; null prints the line alone. */
  schoolManager: string | null;
  /** Every term of the year, in order: each gets its columns, blank until reached. */
  yearTerms: string[];
  reports: {
    student: { name: string; studentNumber: string };
    report: TvetReport;
    notes: CardNotes;
  }[];
};

// The sample's page: A3, 297 × 420 mm.
const PAGE_WIDTH = 841.89;
const PAGE_HEIGHT = 1190.55;
const MARGIN = 30;
const BOTTOM = 36;
// 10pt on A3 (the school's choice, 2026-12-10): 9pt left the page a third empty.
const SIZE = Math.max(MIN_PRINT_SIZE, 10);
const TITLE_SIZE = 14;
// The qualification grid under the title, a little larger (the school, 2026-12-10).
const GRID_SIZE = 12;
const GRID_PAD = 7;
const LINE = 0.5;
// The lines between terms in the module table: bold, in GREEN.
const TERM_RULE_WIDTH = 1.5;
// The module table's sizes, largest first: each report takes the first that
// fits its figures and keeps it on one page (2026-12-10).
const TABLE_SIZES = [10, 9.5, 9, 8.5, 8, 7.5, 7];
// The deliberation list, at SIZE.
const LIST_ROW = 14;
// Room to sign and stamp above the School Manager's line: 40 mm, a common
// round stamp (the school, 2026-12-16; it was about 8 mm).
const SIGN_SPACE = 113;
// The annual report's "School Manager :" heading, with the space under it.
const MANAGER_HEADING = SIZE + 8;
// The School Manager's name under the signature line.
const NAME_ROW = SIZE + 4;
const LOGO = 56;
// Space between the logo and the learner's details on its right.
const LOGO_GAP_RIGHT = 24;
const EMPTY = "—";
const NA = "N/A";
const GREEN = "#166534";
const RED = "#b91c1c";
const FILL = "#eef2f7";
const GROUP_FILL = "#e5e7eb";
// A mark cell with no mark in it (blank, N/A or a missing mark) is shaded grey.
const NO_MARK_FILL = "#e9e9e9";

type Entry = TvetReportsDocument["reports"][number];
type Align = "left" | "center" | "right";
type CellStyle = { bold?: boolean; align?: Align; fill?: string; color?: string };

/**
 * The table at one text size: its row height, padding, turned-title height and
 * column edges. Each figure column is as wide as the widest figure it holds,
 * and the module title takes what is left; null when that leaves too little.
 */
function columns(doc: PDFDocument, report: TvetReport, termCount: number, size: number, force = false) {
  const row = size + 3;
  const pad = size >= 8.5 ? 2 : 1.5;
  const left = MARGIN;
  const right = PAGE_WIDTH - MARGIN;
  const modules = report.groups.flatMap((group) => group.modules);

  doc.font("Helvetica-Bold").fontSize(size);
  const widest = (texts: string[], least: string) =>
    Math.max(doc.widthOfString(least), ...texts.map((text) => doc.widthOfString(text))) + 2 * pad + 1;

  // Every figure a term's four columns hold, its column totals included.
  const termTexts: string[] = [NA, EMPTY];
  for (let t = 0; t < report.terms.length; t++) {
    for (const kind of TVET_KINDS) {
      let sum = 0;
      for (const entryModule of modules) {
        const term = entryModule.terms[t];
        if (!term?.assessed) continue;
        const value = term.parts[kind];
        termTexts.push(part(value));
        if (typeof value === "number") sum += value;
      }
      termTexts.push(figure(Math.round(sum * 10) / 10));
    }
    for (const entryModule of modules) {
      const term = entryModule.terms[t];
      if (term?.assessed && term.mark !== null) termTexts.push(figure(term.mark));
    }
    const total = report.termSummaries[t]?.total;
    if (total != null) termTexts.push(figure(total));
  }
  const annual = modules.flatMap((entryModule) => (entryModule.annual?.average == null ? [] : [figure(entryModule.annual.average)]));
  if (report.year?.total != null) annual.push(figure(report.year.total));

  const partWidth = widest(termTexts, "00.0");
  const weight = widest(modules.map((entryModule) => String(entryModule.weight)), "Max");
  const avg = widest(annual, "00.0");
  const pct = widest([], "100.0");
  const re = widest([], "100");
  const dec = widest([], "NYC");
  doc.font("Helvetica").fontSize(size);
  const code = Math.max(...modules.map((entryModule) => doc.widthOfString(entryModule.code ?? "")), doc.widthOfString("Module")) + 2 * pad + 1;

  const fixed = code + weight + termCount * 4 * partWidth + avg + pct + re + dec;
  const title = right - left - fixed;
  if (!force && title < 80) return null;

  const widths = [code, title, weight];
  for (let t = 0; t < termCount; t++) widths.push(partWidth, partWidth, partWidth, partWidth);
  widths.push(avg, pct, re, dec);
  const x: number[] = [left];
  for (const width of widths) x.push(x.at(-1)! + width);
  // Tall enough for the longest turned title, "Comprehensive Assessment".
  const rotated = Math.ceil(doc.widthOfString("Comprehensive Assessment")) + 8;
  // Indexes: 0 code, 1 title, 2 weight; a term's parts from 3 (its mark last); then the year's four.
  const term = (t: number, k: number) => 3 + 4 * t + k;
  return { x, left, right, term, annual: 3 + 4 * termCount, count: widths.length, size, row, pad, rotated };
}

type Columns = NonNullable<ReturnType<typeof columns>>;

function cell(doc: PDFDocument, cols: Columns, from: number, span: number, y: number, height: number, text: string, style: CellStyle = {}) {
  const x0 = cols.x[from];
  const x1 = cols.x[from + span];
  if (style.fill) doc.rect(x0, y, x1 - x0, height).fill(style.fill);
  doc.rect(x0, y, x1 - x0, height).lineWidth(LINE).strokeColor(PRINT_INK).stroke();
  if (!text) return;
  doc.font(style.bold ? "Helvetica-Bold" : "Helvetica").fontSize(cols.size).fillColor(style.color ?? PRINT_INK);
  const width = x1 - x0 - 2 * cols.pad;
  const textHeight = doc.heightOfString(text, { width });
  doc.text(text, x0 + cols.pad, y + Math.max(cols.pad, (height - textHeight) / 2), { width, align: style.align ?? "center" });
}

/** A column title turned to run upwards, as the sample's are. */
function rotatedCell(doc: PDFDocument, cols: Columns, index: number, y: number, height: number, text: string) {
  const x0 = cols.x[index];
  const width = cols.x[index + 1] - x0;
  doc.rect(x0, y, width, height).fill(FILL);
  doc.rect(x0, y, width, height).lineWidth(LINE).strokeColor(PRINT_INK).stroke();
  doc.save();
  doc.rotate(-90, { origin: [x0, y + height] });
  doc
    .font("Helvetica")
    .fontSize(cols.size)
    .fillColor(PRINT_INK)
    .text(text, x0 + 3, y + height + (width - cols.size) / 2, { width: height - 6, lineBreak: false });
  doc.restore();
}

function part(value: TvetPart): string {
  if (value === "na") return NA;
  if (value === "blank") return "";
  if (value === "missing") return EMPTY;
  return figure(value);
}

export function buildTvetReportsPdf(document: TvetReportsDocument): Promise<Buffer> {
  const doc = new PDFDocument({
    autoFirstPage: false,
    bufferPages: true,
    info: {
      Title:
        document.reports.length === 1
          ? `Learner's assessment report — ${document.reports[0].student.name} — ${document.academicYearName}`
          : `Learners' assessment reports — ${document.className} — ${document.academicYearName}`,
      Author: document.school.name,
    },
  });

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const logo = openOnce(doc, document.logo);
  for (const entry of document.reports) {
    const newPage = () => {
      doc.addPage({ size: "A3", layout: "portrait", margins: { top: 0, left: 0, right: 0, bottom: 0 } });
      drawFooter(doc, entry.report.provisional);
    };
    newPage();
    drawReport(doc, document, logo, entry, newPage);
  }

  doc.end();
  return done;
}

function drawReport(
  doc: PDFDocument,
  document: TvetReportsDocument,
  logo: ReturnType<typeof openOnce>,
  entry: Entry,
  newPage: () => void,
) {
  const { report } = entry;
  const termCount = Math.max(document.yearTerms.length, report.terms.length);
  const bottom = PAGE_HEIGHT - BOTTOM;

  let y = drawTop(doc, document, logo, entry);
  const after = 6 + keyHeight(doc, report) + 6 + deliberationHeight(doc, entry, document.schoolManager);
  // The largest table size whose figures fit their columns and whose report fits the page.
  const sized = TABLE_SIZES.map((size) => columns(doc, report, termCount, size)).filter((cols) => cols !== null);
  const cols = sized.find((each) => y + tableHeight(doc, entry, each, termCount) + after <= bottom) ?? sized.at(-1) ?? columns(doc, report, termCount, TABLE_SIZES.at(-1)!, true)!;
  // Where this page's part of the table starts, for the lines between terms.
  let tableTop = y;
  y = drawTableHeading(doc, document, report, cols, y, true);

  const ensure = (height: number) => {
    if (y + height <= bottom) return;
    drawTermRules(doc, cols, termCount, tableTop, y);
    newPage();
    tableTop = MARGIN;
    y = drawTableHeading(doc, document, report, cols, MARGIN, false);
  };

  for (const group of report.groups) {
    ensure(cols.row * 2);
    cell(doc, cols, 0, cols.count, y, cols.row, group.title.replace(/ modules$/, " Modules"), { bold: true, align: "left", fill: GROUP_FILL });
    y += cols.row;
    for (const entryModule of group.modules) {
      const height = moduleRowHeight(doc, cols, entryModule);
      ensure(height);
      drawModuleRow(doc, cols, report, entryModule, y, height, termCount);
      y += height;
    }
  }

  ensure(4 * cols.row + commentsHeight(doc, cols, entry, termCount));
  y = drawTotals(doc, cols, entry, y, termCount);
  drawTermRules(doc, cols, termCount, tableTop, y);

  if (y + after > bottom) {
    newPage();
    y = MARGIN;
  }
  y = drawKey(doc, report, y + 6);
  drawDeliberation(doc, entry, document.schoolManager, document.printedAt, y + 6);
}

/**
 * The lines between terms, bold and green over the table's own thin ones (the
 * school, 2026-12-16): before the first term, between terms, and before Annual.
 */
function drawTermRules(doc: PDFDocument, cols: Columns, termCount: number, top: number, bottom: number) {
  doc.save();
  doc.lineWidth(TERM_RULE_WIDTH).strokeColor(GREEN);
  // term(termCount, 0) is the first of the annual columns.
  for (let t = 0; t <= termCount; t++) {
    const x = cols.x[cols.term(t, 0)];
    doc.moveTo(x, top).lineTo(x, bottom).stroke();
  }
  doc.restore();
}

/** The table's height at one size, heading to the trainer's comments, on one page. */
function tableHeight(doc: PDFDocument, entry: Entry, cols: Columns, termCount: number) {
  const { report } = entry;
  let height = cols.row + (report.showConduct ? cols.row : 0) + cols.rotated;
  for (const group of report.groups) {
    height += cols.row;
    for (const entryModule of group.modules) height += moduleRowHeight(doc, cols, entryModule);
  }
  return height + 4 * cols.row + commentsHeight(doc, cols, entry, termCount);
}

/**
 * PROVISIONAL while marks are missing: the report's footer. No "Printed ..."
 * line: the user had it removed (2026-12-16).
 */
function drawFooter(doc: PDFDocument, provisional: boolean) {
  if (!provisional) return;
  const left = MARGIN;
  const width = PAGE_WIDTH - 2 * MARGIN;
  const y = PAGE_HEIGHT - BOTTOM + 10;
  doc
    .font("Helvetica-Bold")
    .fontSize(SIZE)
    .fillColor(PRINT_WARNING)
    .text("PROVISIONAL: some marks are not entered yet.", left, y, { width: width * 0.45, lineBreak: false });
}

/** The country and school on the left, the logo in the middle, the learner on the right. */
function drawTop(doc: PDFDocument, document: TvetReportsDocument, logo: ReturnType<typeof openOnce>, entry: Entry) {
  const left = MARGIN;
  const right = PAGE_WIDTH - MARGIN;
  const half = (right - left - LOGO) / 2 - 8;
  const top = MARGIN;

  let y = top;
  const line = (text: string, bold = false) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(SIZE).fillColor(PRINT_INK);
    doc.text(text, left, y, { width: half });
    y += doc.heightOfString(text, { width: half });
  };
  line("REPUBLIC OF RWANDA");
  line("MINISTRY OF EDUCATION");
  if (document.school.location) line(document.school.location);
  line(document.school.name.toUpperCase(), true);
  if (document.school.contact.length > 0) line(document.school.contact.join(" · "));
  const leftEnd = y;

  if (logo) {
    try {
      doc.image(logo, left + (right - left - LOGO) / 2, top, { fit: [LOGO, LOGO], align: "center", valign: "center" });
    } catch {
      // A logo PDFKit cannot read: the report is valid without it.
    }
  }

  const report = entry.report;
  const period = report.kind === "annual" ? "Annual report" : `${report.terms.at(-1)?.name ?? ""} report`;
  // The learner's details start 24pt clear of the logo (the school, 2026-12-16; 8pt was too close).
  const rightX = left + (right - left + LOGO) / 2 + LOGO_GAP_RIGHT;
  const rightWidth = right - rightX;
  let ry = top;
  const pair = (label: string, value: string) => {
    doc.font("Helvetica").fontSize(SIZE).fillColor(PRINT_INK).text(`${label} : `, rightX, ry, { width: rightWidth, continued: true });
    doc.font("Helvetica-Bold").text(value);
    ry = doc.y;
  };
  pair("ACADEMIC YEAR", document.academicYearName);
  pair("LEVEL", document.className);
  pair("LEARNER NAME", entry.student.name);
  pair("LEARNER CODE", entry.student.studentNumber);
  pair("REPORT", period);

  y = Math.max(leftEnd, ry, top + LOGO) + 8;

  // The title, then the qualification in a grid of four.
  const width = right - left;
  const titleBox = TITLE_SIZE + 6;
  doc.rect(left, y, width, titleBox).lineWidth(1).strokeColor(PRINT_INK).stroke();
  doc.font("Helvetica-Bold").fontSize(TITLE_SIZE).fillColor(PRINT_INK).text("LEARNER'S ASSESSMENT REPORT", left, y + 4, { width, align: "center" });
  y += titleBox;

  const trade = document.trade;
  const number = rtqfLevel(document.level);
  const grid = [
    ["RTQF Level", number ? `Level ${number}` : document.level, "Qualification Title", qualificationTitle(document.level, trade?.name ?? null).toUpperCase()],
    ["Trade", trade ? trade.name.toUpperCase() : EMPTY, "Sector", trade ? trade.sector.toUpperCase() : EMPTY],
  ];
  const widths = [width * 0.16, width * 0.3, width * 0.18, width * 0.36];
  for (const row of grid) {
    let height = 0;
    row.forEach((text, index) => {
      doc.font(index % 2 === 0 ? "Helvetica" : "Helvetica-Bold").fontSize(GRID_SIZE);
      height = Math.max(height, doc.heightOfString(text, { width: widths[index] - 2 * GRID_PAD }) + 2 * GRID_PAD);
    });
    let x = left;
    row.forEach((text, index) => {
      doc.rect(x, y, widths[index], height).lineWidth(LINE).strokeColor(PRINT_INK).stroke();
      doc.font(index % 2 === 0 ? "Helvetica" : "Helvetica-Bold").fontSize(GRID_SIZE).fillColor(PRINT_INK);
      const textHeight = doc.heightOfString(text, { width: widths[index] - 2 * GRID_PAD });
      doc.text(text, x + GRID_PAD, y + (height - textHeight) / 2, { width: widths[index] - 2 * GRID_PAD });
      x += widths[index];
    });
    y += height;
  }
  return y + 6;
}

/** The term titles, the behaviour row (first page only) and the turned column titles. */
function drawTableHeading(doc: PDFDocument, document: TvetReportsDocument, report: TvetReport, cols: Columns, y: number, first: boolean) {
  const termCount = Math.max(document.yearTerms.length, report.terms.length);
  cell(doc, cols, 0, 2, y, cols.row, "", { fill: FILL });
  cell(doc, cols, 2, 1, y, cols.row, "Max", { bold: true, fill: FILL });
  for (let t = 0; t < termCount; t++) {
    const name = document.yearTerms[t] ?? report.terms[t]?.name ?? "";
    cell(doc, cols, cols.term(t, 0), 4, y, cols.row, name.toUpperCase(), { bold: true, fill: FILL });
  }
  cell(doc, cols, cols.annual, 4, y, cols.row, "ANNUAL", { bold: true, fill: FILL });
  y += cols.row;

  if (first && report.showConduct) {
    cell(doc, cols, 0, 2, y, cols.row, "Behaviour", { bold: true });
    cell(doc, cols, 2, 1, y, cols.row, "40", { bold: true });
    for (let t = 0; t < termCount; t++) {
      const reached = t < report.terms.length;
      cell(doc, cols, cols.term(t, 0), 4, y, cols.row, reached ? figure(report.termSummaries[t]?.conduct ?? null) : "", { bold: true });
    }
    cell(doc, cols, cols.annual, 4, y, cols.row, report.year ? figure(report.year.conduct) : "", { bold: true });
    y += cols.row;
  }

  cell(doc, cols, 0, 1, y, cols.rotated, "Module Code", { bold: true, fill: FILL });
  cell(doc, cols, 1, 1, y, cols.rotated, "Module Title", { bold: true, fill: FILL });
  rotatedCell(doc, cols, 2, y, cols.rotated, "Module Weight");
  for (let t = 0; t < termCount; t++) {
    rotatedCell(doc, cols, cols.term(t, 0), y, cols.rotated, "Formative Assessment");
    rotatedCell(doc, cols, cols.term(t, 1), y, cols.rotated, "Integrated Assessment");
    rotatedCell(doc, cols, cols.term(t, 2), y, cols.rotated, "Comprehensive Assessment");
    rotatedCell(doc, cols, cols.term(t, 3), y, cols.rotated, "Average Marks");
  }
  rotatedCell(doc, cols, cols.annual, y, cols.rotated, "Annual Average");
  rotatedCell(doc, cols, cols.annual + 1, y, cols.rotated, "Annual %");
  rotatedCell(doc, cols, cols.annual + 2, y, cols.rotated, "Re-assessment");
  rotatedCell(doc, cols, cols.annual + 3, y, cols.rotated, "Decision");
  return y + cols.rotated;
}

function moduleRowHeight(doc: PDFDocument, cols: Columns, module: TvetReportModule) {
  doc.font("Helvetica").fontSize(cols.size);
  const width = cols.x[2] - cols.x[1] - 2 * cols.pad;
  return Math.max(cols.row, doc.heightOfString(module.name, { width }) + 2 * cols.pad);
}

function drawModuleRow(doc: PDFDocument, cols: Columns, report: TvetReport, module: TvetReportModule, y: number, height: number, termCount: number) {
  cell(doc, cols, 0, 1, y, height, module.code ?? "", { align: "left" });
  cell(doc, cols, 1, 1, y, height, module.name, { align: "left" });
  cell(doc, cols, 2, 1, y, height, String(module.weight), { bold: true });
  for (let t = 0; t < termCount; t++) {
    const term = t < report.terms.length ? module.terms[t] : null;
    if (!term?.assessed) {
      // A term reached but not taught: still N/A under integrated for a module that never takes it.
      const reached = t < report.terms.length;
      for (let k = 0; k < 4; k++) markCell(doc, cols, cols.term(t, k), y, height, reached && k === 1 && !module.integrated ? NA : "", { align: "right" });
      continue;
    }
    TVET_KINDS.forEach((kind, k) => markCell(doc, cols, cols.term(t, k), y, height, part(term.parts[kind]), { align: "right" }));
    markCell(doc, cols, cols.term(t, 3), y, height, term.mark === null ? EMPTY : figure(term.mark), { align: "right", bold: true, fill: FILL });
  }
  const annual = module.annual;
  markCell(doc, cols, cols.annual, y, height, annual?.average == null ? "" : figure(annual.average), { align: "right", bold: true });
  markCell(doc, cols, cols.annual + 1, y, height, annual?.percent == null ? "" : annual.percent.toFixed(1), { align: "right" });
  cell(doc, cols, cols.annual + 2, 1, y, height, annual?.reassessment == null ? "" : String(annual.reassessment), { align: "right" });
  cell(doc, cols, cols.annual + 3, 1, y, height, annual?.decision ?? "", { bold: true, color: annual?.decision === "NYC" ? RED : GREEN });
}

/** A one-column mark cell, shaded grey when it holds no mark. */
function markCell(doc: PDFDocument, cols: Columns, column: number, y: number, height: number, text: string, style: Parameters<typeof cell>[7]) {
  const empty = text === "" || text === NA || text === EMPTY;
  cell(doc, cols, column, 1, y, height, text, empty ? { ...style, fill: NO_MARK_FILL } : style);
}

/** Whether any term on the report has a trainer's comment typed in the app. */
function hasTrainerComments(entry: Entry) {
  return entry.notes.terms.slice(0, entry.report.terms.length).some((note) => note?.classTeacherRemark);
}

/**
 * The trainer's comments row's height; 0 when none was typed, and the row is
 * then left off the report (the school, 2026-12-16), not printed empty.
 */
function commentsHeight(doc: PDFDocument, cols: Columns, entry: Entry, termCount: number) {
  if (!hasTrainerComments(entry)) return 0;
  doc.font("Helvetica").fontSize(cols.size);
  let height = 2 * cols.row;
  for (let t = 0; t < Math.min(termCount, entry.report.terms.length); t++) {
    const text = entry.notes.terms[t]?.classTeacherRemark;
    const width = cols.x[cols.term(t, 0) + 4] - cols.x[cols.term(t, 0)] - 2 * cols.pad;
    if (text) height = Math.max(height, doc.heightOfString(text, { width }) + 2 * cols.pad);
  }
  return height;
}

/** Totals of the weights and marks, the percentages and positions, then the trainer's comments (when any). */
function drawTotals(doc: PDFDocument, cols: Columns, entry: Entry, y: number, termCount: number) {
  const { report } = entry;
  const label = (text: string, height = cols.row) => cell(doc, cols, 0, 3, y, height, text, { bold: true, align: "right" });
  const reached = (t: number) => t < report.terms.length;
  const year = report.year;
  const modules = report.groups.flatMap((group) => group.modules);

  label("Total weights of assessed modules:");
  for (let t = 0; t < termCount; t++) {
    const summary = report.termSummaries[t];
    cell(doc, cols, cols.term(t, 0), 4, y, cols.row, reached(t) && summary?.possible ? String(summary.possible) : "", { bold: true });
  }
  cell(doc, cols, cols.annual, 4, y, cols.row, year?.possible ? String(year.possible) : "", { bold: true });
  y += cols.row;

  label("TOTAL :");
  for (let t = 0; t < termCount; t++) {
    if (!reached(t)) {
      for (let k = 0; k < 4; k++) cell(doc, cols, cols.term(t, k), 1, y, cols.row, "");
      continue;
    }
    // Each kind's column added up, as the sample prints them; the term's total under the marks.
    TVET_KINDS.forEach((kind, k) => {
      const values = modules.flatMap((module) => {
        const term = module.terms[t];
        return term?.assessed && typeof term.parts[kind] === "number" ? [term.parts[kind] as number] : [];
      });
      const sum = values.length ? figure(Math.round(values.reduce((a, b) => a + b, 0) * 10) / 10) : "";
      cell(doc, cols, cols.term(t, k), 1, y, cols.row, sum, { align: "right" });
    });
    const total = report.termSummaries[t]?.total ?? null;
    cell(doc, cols, cols.term(t, 3), 1, y, cols.row, total === null ? EMPTY : figure(total), { align: "right", bold: true, fill: FILL });
  }
  cell(doc, cols, cols.annual, 1, y, cols.row, year ? (year.total === null ? EMPTY : figure(year.total)) : "", { align: "right", bold: true });
  cell(doc, cols, cols.annual + 1, 3, y, cols.row, "");
  y += cols.row;

  const percent = (value: number | null) => (value === null ? EMPTY : value.toFixed(2));
  label("PERCENTAGE :");
  for (let t = 0; t < termCount; t++) {
    cell(doc, cols, cols.term(t, 0), 4, y, cols.row, reached(t) ? percent(report.termSummaries[t]?.percentage ?? null) : "", { bold: true });
  }
  cell(doc, cols, cols.annual, 4, y, cols.row, year ? percent(year.percentage) : "", { bold: true });
  y += cols.row;

  const position = (value: number | null, size: number) => (value === null ? EMPTY : `${value}/${size}`);
  label("POSITION :");
  for (let t = 0; t < termCount; t++) {
    const summary = report.termSummaries[t];
    cell(doc, cols, cols.term(t, 0), 4, y, cols.row, reached(t) && summary ? position(summary.position, summary.size) : "", { bold: true });
  }
  cell(doc, cols, cols.annual, 4, y, cols.row, year ? position(year.position, year.size) : "", { bold: true });
  y += cols.row;

  const height = commentsHeight(doc, cols, entry, termCount);
  if (height === 0) return y;
  label("Class Trainer's Comments & signature:", height);
  for (let t = 0; t < termCount; t++) {
    const text = reached(t) ? entry.notes.terms[t]?.classTeacherRemark ?? "" : "";
    cell(doc, cols, cols.term(t, 0), 4, y, height, text, { align: "left" });
  }
  cell(doc, cols, cols.annual, 4, y, height, "");
  return y + height;
}

function keyLines(report: TvetReport): [string, string][] {
  const lines = report.passLines;
  const soFar = report.kind === "term" ? ` Annual: so far, to ${report.terms.at(-1)?.name ?? "this term"}.` : "";
  const out: [string, string][] = [
    ["Module Weight", ` = Credits × 10.  N/A: Not Applicable, C: Competent, NYC: Not Yet Competent, —: not yet.${soFar}`],
    ["Passing Line", `: ${lines.complementary}% Complementary, ${lines.general}% General and ${lines.specific}% Specific Modules.`],
    ["Module Annual Average", ": (avg. Formative Assessment + avg. Integrated Assessment + avg. Comprehensive Assessment) ÷ number given, over the terms given."],
  ];
  return out;
}

function keyHeight(doc: PDFDocument, report: TvetReport) {
  const width = PAGE_WIDTH - 2 * MARGIN;
  doc.font("Helvetica").fontSize(SIZE);
  return keyLines(report).reduce((sum, [label, text]) => sum + doc.heightOfString(label + text, { width }) + 1, 0);
}

function drawKey(doc: PDFDocument, report: TvetReport, y: number) {
  const width = PAGE_WIDTH - 2 * MARGIN;
  for (const [label, text] of keyLines(report)) {
    doc.font("Helvetica-Bold").fontSize(SIZE).fillColor(PRINT_INK).text(label, MARGIN, y, { width, continued: true });
    doc.font("Helvetica").text(text);
    y = doc.y + 1;
  }
  return y;
}

/** The comment typed on the Remarks page, else one from the results (`suggestedManagerComment`). */
function schoolManagerComment(entry: Entry) {
  const typed =
    entry.report.kind === "annual"
      ? entry.notes.year?.headTeacherComment ?? null
      : entry.notes.terms[entry.report.terms.length - 1]?.headTeacherComment ?? null;
  return typed?.trim() ? typed : suggestedManagerComment(entry.report);
}

function deliberationHeight(doc: PDFDocument, entry: Entry, manager: string | null) {
  const comment = schoolManagerComment(entry);
  doc.font("Helvetica").fontSize(SIZE);
  const rightWidth = (PAGE_WIDTH - 2 * MARGIN) * 0.42 - 14;
  const commentHeight = comment ? doc.heightOfString(comment, { width: rightWidth }) + SIZE + 6 : 0;
  const annual = entry.report.kind === "annual";
  // On the annual report its own "School Manager :" heading; then the date,
  // the space to sign and stamp, the line, the School Manager's name and the caption.
  const own = (annual ? MANAGER_HEADING : 0) + commentHeight + SIZE + 4 + SIGN_SPACE + (manager ? NAME_ROW : 0) + 14;
  // A term's report has no deliberation yet: the School Manager's part alone.
  return annual ? Math.max(DELIBERATIONS.length * LIST_ROW + 6, own) : own;
}

/** RTB's five deliberations, the chosen one ticked; the School Manager on the right. */
function drawDeliberation(doc: PDFDocument, entry: Entry, manager: string | null, printedAt: Date, y: number) {
  const left = MARGIN;
  const right = PAGE_WIDTH - MARGIN;
  const width = right - left;
  const height = deliberationHeight(doc, entry, manager);
  doc.rect(left, y, width, height).lineWidth(LINE).strokeColor(PRINT_INK).stroke();

  const labelWidth = width * 0.2;
  const annual = entry.report.kind === "annual";
  doc
    .font("Helvetica-Bold")
    .fontSize(SIZE)
    .fillColor(PRINT_INK)
    // At the top, beside the list's first line: the box is now tall for the stamp.
    .text(annual ? "Deliberation :" : "School Manager :", left + 6, y + 6, { width: labelWidth - 6 });

  // The annual report's list, each with its box, the chosen one ticked.
  const chosen = annual ? entry.notes.year?.deliberation ?? null : null;
  const listX = left + labelWidth;
  const listWidth = width * 0.38 - 4;
  const boxX = listX + listWidth - LIST_ROW;
  let ly = y + 4;
  for (const name of annual ? DELIBERATIONS : []) {
    doc
      .font(name === chosen ? "Helvetica-Bold" : "Helvetica")
      .fontSize(SIZE)
      .fillColor(PRINT_INK)
      .text(DELIBERATION_LABELS[name], listX, ly + 2, { width: listWidth - LIST_ROW - 4, lineBreak: false });
    doc.rect(boxX, ly, LIST_ROW - 2, LIST_ROW - 2).lineWidth(LINE).strokeColor(PRINT_INK).stroke();
    if (name === chosen) {
      // A tick drawn as two strokes: Helvetica has no check mark.
      doc.moveTo(boxX + 2.5, ly + 6.5).lineTo(boxX + 5, ly + 10).lineTo(boxX + 10.5, ly + 2.5).lineWidth(1.4).strokeColor(PRINT_INK).stroke();
    }
    ly += LIST_ROW;
  }

  // The School Manager: comment, date, signature and stamp.
  const divider = left + width * 0.58;
  const rx = divider + 8;
  const rWidth = right - rx - 6;
  let ry = y + 4;
  if (annual) {
    // The deliberation's label took the box's own heading, so the School
    // Manager gets one of its own, set apart by a line (2026-12-16).
    doc.moveTo(divider, y).lineTo(divider, y + height).lineWidth(LINE).strokeColor(PRINT_INK).stroke();
    doc.font("Helvetica-Bold").fontSize(SIZE).fillColor(PRINT_INK).text("School Manager :", rx, y + 6, { width: rWidth });
    ry = y + 4 + MANAGER_HEADING;
  }
  const comment = schoolManagerComment(entry);
  if (comment) {
    doc.font("Helvetica-Bold").fontSize(SIZE).fillColor(PRINT_INK).text("School Manager's comment:", rx, ry, { width: rWidth });
    ry = doc.y;
    doc.font("Helvetica").fontSize(SIZE).fillColor(PRINT_INK).text(comment, rx, ry, { width: rWidth });
    ry = doc.y + 4;
  }
  doc.font("Helvetica").fontSize(SIZE).fillColor(PRINT_INK).text(`Date: ${formatNumericKigaliDate(printedAt)}`, rx, ry, { width: rWidth, align: "center" });
  const signY = y + height - 14;
  // The line, then the School Manager's name under it (from Staff, 2026-12-16), then the caption.
  const lineY = signY - 2 - (manager ? NAME_ROW : 0);
  doc.moveTo(rx + rWidth * 0.15, lineY).lineTo(rx + rWidth * 0.85, lineY).lineWidth(LINE).strokeColor(PRINT_SECONDARY).stroke();
  if (manager) {
    // One line: a long name is set smaller, down to 7pt, rather than wrapped or cut.
    const name = manager.toUpperCase();
    let size = SIZE;
    doc.font("Helvetica-Bold");
    while (size > 7 && doc.fontSize(size).widthOfString(name) > rWidth) size -= 0.5;
    doc.fontSize(size).fillColor(PRINT_INK).text(name, rx, lineY + 3, { width: rWidth, align: "center", lineBreak: false });
  }
  doc
    .font("Helvetica")
    .fontSize(SIZE)
    .fillColor(PRINT_INK)
    .text("School Manager (signature and stamp)", rx, signY, { width: rWidth, align: "center", lineBreak: false });
}
