import PDFDocument from "pdfkit";

import { SchoolCategory } from "@/lib/generated/prisma/enums";
import {
  MIN_PRINT_SIZE,
  PRINT_BAND,
  PRINT_INK,
  PRINT_RULE,
  PRINT_SECONDARY,
  PRINT_WARNING,
} from "@/lib/pdf/print-style";
import { decisionWording, type CardNotes, type ReportCard } from "@/lib/report-cards";
import { wordingFor, type Wording } from "@/lib/wording";

/**
 * Student report cards as a PDF (Studies, 2026-11-04): one portrait A4 page
 * per student (landscape, as `documents/Sample-Report-Card.pdf`, until
 * 2026-11-09, when the user found it too wide). A class's
 * cards come as one file to print in a single run; one student's as a file of
 * one page.
 *
 * Every figure comes from `buildReportCards`; this file only draws. What the
 * app does not record (the class teacher's remarks, the head teacher's
 * comment, the end-of-year decision) is left as ruled space to write in.
 *
 * Server-only: PDFKit reaches for `fs` to load its font metrics.
 */

export type ReportCardsDocument = {
  /** `contact`: the P.O. Box, phone and email the school gave, as printed; may be empty. */
  school: { name: string; location: string; contact: string[] };
  /** PNG bytes, or null to leave the top-left corner empty. */
  logo: Buffer | null;
  /** Rwanda's national emblem as PNG bytes, for the top-right corner; null leaves it empty. */
  emblem: Buffer | null;
  className: string;
  /** The class's level, e.g. "Primary 5": what a promotion is to. */
  classLevel: string;
  academicYearName: string;
  cards: {
    student: { name: string; studentNumber: string; gender: string | null };
    card: ReportCard;
    /** What was typed for the card; whatever is null gets a ruled line. */
    notes: CardNotes;
  }[];
  printedAt: Date;
  /** The school's words (a TVET school's levels and modules); General Education's when left out. */
  wording?: Wording;
};

const GENERAL_WORDING = wordingFor({ category: SchoolCategory.GENERAL_EDUCATION });

// Inked for paper (print-style.ts), with the sample card's navy for headings.
// Exported for the TVET learner's report (lib/pdf/tvet-report.ts), which
// shares the card's look.
export const INK = PRINT_INK;
export const MUTED = PRINT_SECONDARY;
export const RULE = PRINT_RULE;
export const BAND = PRINT_BAND;
export const NAVY = "#1f3a5f";
export const TINT = "#eef2f7";
export const GRID = "#9ca3af";

const MARGIN = 36;
/** The height of the school's logo and of the emblem, in the top corners. */
const LOGO_SIZE = 52;
/**
 * Rwanda's emblem (`public/images/Rwanda.png`, 300 x 200): its canvas is 1.5
 * times as wide as tall, and the emblem's visible right edge sits at 80% of
 * that width (pixels 60-239 are drawn, the rest transparent).
 */
const EMBLEM_ASPECT = 1.5;
const EMBLEM_VISIBLE_RIGHT = 0.8;
const SIZE = MIN_PRINT_SIZE;
const CELL_PAD = 4;
/** Row heights the marks table may use, roomiest first, until it fits. */
const ROW_MAX = 17;
const ROW_MIN = 11.5;
/**
 * Each figure column's width on the portrait page. The annual card has 15
 * (Max per term, three terms, the year), which leaves the subject column
 * about 140pt; a term card has fewer, and its subject column takes the room
 * the figures do not need. "Exam" in bold at 9pt is the widest heading.
 */
const COLUMN_MIN = 25.5;
const COLUMN_MAX = 46;

/**
 * Spacing for the parts around the marks table. A class with many subjects
 * (Senior 4 has 17) uses the compact set so the card still fits on one page;
 * past that, the remarks and signatures move to a second page.
 */
type Spacing = {
  /** Each of the table's two heading rows. */
  headRow: number;
  /** Between the remark lines, and between the lines in the box. */
  lineGap: number;
  /** Above the remarks. */
  remarksGap: number;
  /** From the remarks to the signature lines. */
  signatureGap: number;
};

const ROOMY: Spacing = { headRow: ROW_MAX, lineGap: 20, remarksGap: 10, signatureGap: 34 };
const COMPACT: Spacing = { headRow: 13, lineGap: 16, remarksGap: 6, signatureGap: 24 };
/** A signature line's caption under it. */
const CAPTION_HEIGHT = 14;
/** The key's two lines and the gap above them. */
const KEY_HEIGHT = 27;

const EMPTY = "—";

/** One decimal at most, and none when whole: 41, 41.5. */
export function figure(value: number | null | undefined): string {
  if (value === null || value === undefined) return EMPTY;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

const percent = (value: number | null) => (value === null ? EMPTY : `${value.toFixed(1)}%`);

export function buildReportCardsPdf(document: ReportCardsDocument): Promise<Buffer> {
  const kind = document.cards[0]?.card.kind ?? "term";
  const period = kind === "annual" ? "Annual report" : `${document.cards[0]?.card.terms.at(-1)?.name ?? ""} report`;

  const doc = new PDFDocument({
    autoFirstPage: false,
    bufferPages: true,
    info: {
      Title:
        document.cards.length === 1
          ? `Report card — ${document.cards[0].student.name} — ${document.academicYearName}`
          : `Report cards — ${document.className} — ${document.academicYearName}`,
      Author: document.school.name,
    },
  });

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));

  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  // The logo and the emblem are parsed once and stored in the file once, then
  // drawn on every card: given as bytes, PDFKit would store a copy per page
  // (about 58 KB each for the emblem, so 2.3 MB in a class of 40).
  const images: CardImages = {
    logo: openOnce(doc, document.logo),
    emblem: openOnce(doc, document.emblem),
  };

  // Whether each page's card is provisional, for its footer.
  const provisionalPages: boolean[] = [];
  const newPage = (provisional: boolean) => {
    doc.addPage({ size: "A4", layout: "portrait", margin: MARGIN });
    provisionalPages.push(provisional);
  };

  for (const entry of document.cards) {
    newPage(entry.card.provisional);
    drawCard(doc, document, images, entry, period, () => newPage(entry.card.provisional));
  }

  drawFooters(doc, provisionalPages);
  doc.end();

  return done;
}

type Entry = ReportCardsDocument["cards"][number];

/** An image parsed once by `openImage`, to draw on many pages. */
type PDFImage = ReturnType<PDFDocument["openImage"]>;

export type CardImages = { logo: PDFImage | null; emblem: PDFImage | null };

/** An image parsed for reuse, or null when there is none or PDFKit cannot read it (the card is valid without it). */
export function openOnce(doc: PDFDocument, bytes: Buffer | null): PDFImage | null {
  if (!bytes) return null;
  try {
    return doc.openImage(bytes);
  } catch {
    return null;
  }
}

export function bounds(doc: PDFDocument) {
  return {
    left: doc.page.margins.left,
    right: doc.page.width - doc.page.margins.right,
    top: doc.page.margins.top,
    bottom: doc.page.height - doc.page.margins.bottom,
  };
}

function drawCard(
  doc: PDFDocument,
  document: ReportCardsDocument,
  images: CardImages,
  entry: Entry,
  period: string,
  addPage: () => void,
) {
  const w = document.wording ?? GENERAL_WORDING;
  let y = drawHeader(doc, document, images, period);
  y = drawStudent(doc, document, entry, y + 10);

  // Everything under the key: the remarks as typed (measured, not drawn),
  // the signature lines and their captions.
  const belowKey = (spacing: Spacing) =>
    spacing.remarksGap +
    drawRemarks(doc, entry, document.classLevel, 0, spacing, false, w) +
    spacing.signatureGap +
    CAPTION_HEIGHT;

  // Roomy unless the subjects would then need rows shorter than the roomy
  // minimum; compact rows may go down to ROW_MIN.
  const { top, bottom } = bounds(doc);
  const roomyRoom = bottom - (y + 10) - 2 * ROOMY.headRow - KEY_HEIGHT - belowKey(ROOMY);
  const spacing = tableLayout(doc, entry.card, w).rowHeightFor(roomyRoom) >= 12.5 ? ROOMY : COMPACT;
  const below = belowKey(spacing);

  y = drawMarks(doc, entry.card, y + 10, spacing, below, addPage, w);
  y = drawKey(doc, entry.card, y + 5, w);

  if (y + below > bottom) {
    addPage();
    y = top;
  }
  y = drawRemarks(doc, entry, document.classLevel, y + spacing.remarksGap, spacing, true, w);
  drawSignatures(doc, Math.max(y + spacing.signatureGap, bottom - 26), w);
}

/**
 * The top of the card (2026-11-09): the school's logo in the top-left corner,
 * Rwanda's national emblem in the top-right, and between them, centred, the
 * school's name, location and contact details, "STUDENT REPORT CARD" and the
 * period. Nothing is cut: a long school name is set smaller, down to 11pt,
 * and wraps beyond that. A missing logo or emblem leaves its corner empty and
 * the text where it is.
 */
export function drawHeader(
  doc: PDFDocument,
  document: Pick<ReportCardsDocument, "school" | "academicYearName">,
  images: CardImages,
  period: string,
  title: string = "STUDENT REPORT CARD",
) {
  const { left, right, top } = bounds(doc);

  if (images.logo) {
    try {
      doc.image(images.logo, left, top, { fit: [LOGO_SIZE, LOGO_SIZE], align: "center", valign: "center" });
    } catch {
      // An image PDFKit cannot read: the card is still valid without it.
    }
  }

  if (images.emblem) {
    try {
      // The emblem fills the middle 60% of its canvas (EMBLEM_*): placed so
      // its visible right edge meets the margin.
      const width = LOGO_SIZE * EMBLEM_ASPECT;
      doc.image(images.emblem, right - width * EMBLEM_VISIBLE_RIGHT, top, { fit: [width, LOGO_SIZE] });
    } catch {
      // As for the logo.
    }
  }

  // The text column between the two corners, the same on both sides so it
  // stays centred on the page.
  const textLeft = left + LOGO_SIZE + 12;
  const width = right - left - 2 * (LOGO_SIZE + 12);
  const centred = { width, align: "center" as const };

  let size = 16;
  doc.font("Helvetica-Bold");
  while (size > 11 && doc.fontSize(size).widthOfString(document.school.name) > width) size -= 0.5;

  let y = top;
  doc.fontSize(size).fillColor(NAVY).text(document.school.name, textLeft, y, centred);
  y += doc.heightOfString(document.school.name, { width }) + 1;

  doc.font("Helvetica").fontSize(9.5).fillColor(MUTED).text(document.school.location, textLeft, y, centred);
  y += doc.heightOfString(document.school.location, { width });

  // The contact details from Settings, on a line of their own.
  const contact = document.school.contact.join(" · ");
  if (contact) {
    doc.font("Helvetica").fontSize(SIZE).fillColor(MUTED).text(contact, textLeft, y + 1, centred);
    y += doc.heightOfString(contact, { width }) + 1;
  }

  y += 4;
  doc.font("Helvetica-Bold").fontSize(12).fillColor(NAVY).text(title, textLeft, y, centred);
  y += doc.heightOfString(title, { width }) + 1;

  const when = `Academic year ${document.academicYearName} · ${period}`;
  doc.font("Helvetica").fontSize(9.5).fillColor(MUTED).text(when, textLeft, y, centred);
  y += doc.heightOfString(when, { width });

  // Under the text or the corner images, whichever reaches lower.
  const rule = Math.max(y, top + LOGO_SIZE) + 6;
  doc.moveTo(left, rule).lineTo(right, rule).lineWidth(1.5).strokeColor(NAVY).stroke();

  return rule;
}

/**
 * The strip of who the card is for. Nothing in it is cut (2026-11-09: a
 * portrait page cut long names): the name has the widest field, and a value
 * still too long for its field wraps onto more lines, the strip growing to
 * hold the longest. A student's name may be up to 150 characters.
 */
function drawStudent(doc: PDFDocument, document: ReportCardsDocument, entry: Entry, y: number) {
  const { left, right } = bounds(doc);
  const fields: { label: string; value: string; weight: number }[] = [
    { label: "NAME", value: entry.student.name, weight: 2 },
    { label: "STUDENT ID", value: entry.student.studentNumber, weight: 1 },
    { label: (document.wording ?? GENERAL_WORDING).Class.toUpperCase(), value: document.className, weight: 1.4 },
    { label: "GENDER", value: entry.student.gender ?? EMPTY, weight: 0.6 },
  ];
  const unit = (right - left) / fields.reduce((sum, field) => sum + field.weight, 0);
  const VALUE_TOP = 17;
  const BOTTOM_PAD = 5;

  let x = left;
  const placed = fields.map((field) => {
    const textWidth = field.weight * unit - 12;
    const valueHeight = doc.font("Helvetica-Bold").fontSize(10).heightOfString(field.value, { width: textWidth });
    const at = x;
    x += field.weight * unit;
    return { ...field, x: at + 7, textWidth, valueHeight };
  });
  const height = Math.max(34, VALUE_TOP + Math.max(...placed.map((field) => field.valueHeight)) + BOTTOM_PAD);

  doc.rect(left, y, right - left, height).fill(TINT);

  for (const field of placed) {
    doc
      .font("Helvetica")
      .fontSize(SIZE)
      .fillColor(MUTED)
      .text(field.label, field.x, y + 5, { width: field.textWidth, lineBreak: false });
    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor(INK)
      .text(field.value, field.x, y + VALUE_TOP, { width: field.textWidth });
  }

  return y + height;
}

type Group = { title: string; columns: string[] };
type Cell = { text: string; span?: number; bold?: boolean; muted?: boolean };

function groupsFor(card: ReportCard): Group[] {
  const groups: Group[] = [{ title: "Max per term", columns: ["Test", "Exam", "Total"] }];

  // The card's term and the ones before it; on the annual card, every term.
  for (const term of card.terms) {
    groups.push({ title: term.name, columns: ["Test", "Exam", "Total"] });
  }
  if (card.annual) {
    groups.push({ title: "Annual", columns: ["Max", "Total", "%"] });
  }

  return groups;
}

function subjectCells(card: ReportCard, subject: ReportCard["subjects"][number]): Cell[] {
  const cells: Cell[] = [
    { text: subject.max ? figure(subject.max.cat) : EMPTY, muted: true },
    { text: subject.max ? figure(subject.max.exam) : EMPTY, muted: true },
    { text: subject.max ? figure(subject.max.total) : EMPTY, muted: true },
  ];

  subject.terms.forEach((cell) => {
    cells.push({ text: figure(cell?.cat) }, { text: figure(cell?.exam) }, { text: figure(cell?.total), bold: true });
  });
  if (card.annual) {
    cells.push(
      { text: figure(subject.annual?.max), muted: true },
      { text: figure(subject.annual?.total), bold: true },
      { text: subject.annual?.percentage == null ? EMPTY : subject.annual.percentage.toFixed(1), bold: true },
    );
  }

  return cells;
}

/** The four rows under the subjects: one figure per block, spanning it. */
function summaryRows(card: ReportCard, w: Wording): { label: string; cells: Cell[] }[] {
  const termSpan = 3;
  const position = (value: number | null, size: number) => (value === null ? EMPTY : `${value} / ${size}`);

  const rows: { label: string; cells: Cell[] }[] = [
    {
      label: "Total",
      cells: [
        { text: figure(card.maxPerTerm), span: 3 },
        ...card.termSummaries.map((summary) => ({ text: figure(summary.total), span: termSpan, bold: true })),
      ],
    },
    {
      label: "Percentage",
      cells: [
        { text: "", span: 3 },
        ...card.termSummaries.map((summary) => ({ text: percent(summary.percentage), span: termSpan, bold: true })),
      ],
    },
    {
      label: `Position in ${w.class}`,
      cells: [
        { text: "", span: 3 },
        ...card.termSummaries.map((summary) => ({ text: position(summary.position, summary.classSize), span: termSpan })),
      ],
    },
  ];

  if (card.showConduct) {
    rows.push({
      label: "Conduct (out of 40)",
      cells: [
        { text: "40", span: 3 },
        ...card.termSummaries.map((summary) => ({ text: figure(summary.conduct), span: termSpan })),
      ],
    });
  }

  if (card.annual) {
    const annual = card.annual;
    rows[0].cells.push({ text: figure(annual.possible), muted: true }, { text: figure(annual.total), bold: true }, { text: "" });
    rows[1].cells.push({ text: percent(annual.percentage), span: 3, bold: true });
    rows[2].cells.push({ text: position(annual.position, annual.classSize), span: 3 });
    if (card.showConduct) {
      rows[3].cells.push(
        { text: figure(annual.conduct?.possible), muted: true },
        { text: figure(annual.conduct?.total), bold: true },
        { text: annual.conduct?.percentage == null ? EMPTY : annual.conduct.percentage.toFixed(1), bold: true },
      );
    }
  }

  return rows;
}

/**
 * How the marks table divides the page's width, and how tall its rows must
 * be: shared by the card's fitting and the table's drawing so they agree.
 *
 * The figure columns share what the subject column leaves, by weight: the
 * annual Total and % take more, so a year's total such as 1422.3 in bold
 * fits. The subject column fits its longest label, within what the figures
 * leave: no figure column goes below COLUMN_MIN or stretches past COLUMN_MAX
 * (the subject column takes the rest, so the table still spans the page). A
 * subject name still too long wraps onto a second line, and its row grows.
 */
function tableLayout(doc: PDFDocument, card: ReportCard, w: Wording) {
  const { left, right } = bounds(doc);
  const groups = groupsFor(card);
  const summaries = summaryRows(card, w);

  const weights = groups.flatMap((group) =>
    group.title === "Annual" ? [1, 1.35, 1.15] : group.columns.map(() => 1),
  );
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);

  const tableWidth = right - left;
  doc.fontSize(SIZE);
  const widestLabel = Math.max(
    ...card.subjects.map((subject) => doc.font("Helvetica").widthOfString(subject.name)),
    ...summaries.map((row) => doc.font("Helvetica-Bold").widthOfString(row.label)),
  );
  const subjectWidth = Math.min(
    Math.max(widestLabel + CELL_PAD * 2 + 1, tableWidth - totalWeight * COLUMN_MAX),
    tableWidth - totalWeight * COLUMN_MIN,
  );
  const unit = (tableWidth - subjectWidth) / totalWeight;
  const starts = weights.reduce<number[]>((xs, weight) => [...xs, xs[xs.length - 1] + weight * unit], [0]);
  const columnX = (index: number) => left + subjectWidth + starts[index];
  const spanWidth = (index: number, span: number) => starts[index + span] - starts[index];

  const labelWidth = subjectWidth - CELL_PAD * 2;
  const lineHeight = doc.font("Helvetica").fontSize(SIZE).heightOfString("X");
  const lines = new Map(
    card.subjects.map((subject) => [
      subject.id,
      Math.min(2, Math.round(doc.font("Helvetica").fontSize(SIZE).heightOfString(subject.name, { width: labelWidth }) / lineHeight)),
    ]),
  );
  const twoLineHeight = 2 * lineHeight + 5;
  const wrapped = [...lines.values()].filter((count) => count > 1).length;
  const bodyRows = card.subjects.length + summaries.length;

  /** The height of a one-line row if the table is to fill `room`, before clamping. */
  const rowHeightFor = (room: number) => (room - wrapped * twoLineHeight) / Math.max(bodyRows - wrapped, 1);

  return { groups, summaries, subjectWidth, labelWidth, columnX, spanWidth, lineHeight, lines, twoLineHeight, rowHeightFor };
}

function drawMarks(
  doc: PDFDocument,
  card: ReportCard,
  startY: number,
  spacing: Spacing,
  /** Room to keep under the key. */
  belowKey: number,
  addPage: () => void,
  w: Wording,
) {
  const { left, right, top, bottom } = bounds(doc);
  const { groups, summaries, subjectWidth, labelWidth, columnX, spanWidth, lineHeight, lines, twoLineHeight, rowHeightFor } =
    tableLayout(doc, card, w);

  const headRow = spacing.headRow;
  const headerHeight = 2 * headRow;
  const room = bottom - startY - headerHeight - KEY_HEIGHT - belowKey;
  const rowHeight = Math.max(ROW_MIN, Math.min(ROW_MAX, rowHeightFor(room)));

  const textY = (y: number, height: number) => y + (height - SIZE) / 2 + 0.5;
  // One line in a cell, cut with an ellipsis rather than wrapped into the next.
  const oneLine = (width: number) => ({ width, height: SIZE + 2, lineBreak: false, ellipsis: true });

  const drawHead = (y: number) => {
    doc.rect(left, y, right - left, headerHeight).fill(TINT);
    doc.font("Helvetica-Bold").fontSize(SIZE).fillColor(NAVY);
    doc.text(w.Subject, left + CELL_PAD, textY(y, headerHeight), oneLine(subjectWidth - CELL_PAD * 2));

    let index = 0;
    for (const group of groups) {
      const x = columnX(index);
      const width = spanWidth(index, group.columns.length);
      doc.text(group.title, x, textY(y, headRow), { ...oneLine(width), align: "center" });
      group.columns.forEach((column, offset) => {
        doc.text(column, columnX(index + offset), textY(y + headRow, headRow), {
          ...oneLine(spanWidth(index + offset, 1)),
          align: "center",
        });
      });
      // Lines: around the group, under its title, between its columns.
      doc.lineWidth(0.5).strokeColor(GRID);
      doc.moveTo(x, y).lineTo(x, y + headerHeight).stroke();
      doc.moveTo(x, y + headRow).lineTo(x + width, y + headRow).stroke();
      for (let offset = 1; offset < group.columns.length; offset++) {
        const lineX = columnX(index + offset);
        doc.moveTo(lineX, y + headRow).lineTo(lineX, y + headerHeight).stroke();
      }
      index += group.columns.length;
    }

    doc.moveTo(left, y + headerHeight).lineTo(right, y + headerHeight).lineWidth(0.5).strokeColor(GRID).stroke();
    return y + headerHeight;
  };

  // A subject name too long for its column wraps onto a second line (and is
  // cut after that), and its row grows to hold it.
  const heightOf = (count: number) => (count > 1 ? Math.max(rowHeight, twoLineHeight) : rowHeight);

  const drawRow = (
    y: number,
    label: string,
    cells: Cell[],
    options: { band: boolean; summary: boolean; lines?: number },
  ) => {
    const lines = options.lines ?? 1;
    const height = heightOf(lines);
    if (options.band) doc.rect(left, y, right - left, height).fill(BAND);

    doc
      .font(options.summary ? "Helvetica-Bold" : "Helvetica")
      .fontSize(SIZE)
      .fillColor(INK);
    if (lines > 1) {
      doc.text(label, left + CELL_PAD, y + (height - lines * lineHeight) / 2 + 0.5, {
        width: labelWidth,
        height: lines * lineHeight + 1,
        ellipsis: true,
      });
    } else {
      doc.text(label, left + CELL_PAD, textY(y, height), oneLine(labelWidth));
    }

    let index = 0;
    doc.lineWidth(0.5).strokeColor(GRID);
    for (const cell of cells) {
      const span = cell.span ?? 1;
      const x = columnX(index);
      doc
        .font(cell.bold ? "Helvetica-Bold" : "Helvetica")
        .fillColor(cell.muted ? MUTED : INK)
        .text(cell.text, x, textY(y, height), { ...oneLine(spanWidth(index, span)), align: "center" });
      doc.moveTo(x, y).lineTo(x, y + height).stroke();
      index += span;
    }

    doc.moveTo(left, y + height).lineTo(right, y + height).stroke();
    return y + height;
  };

  let tableTop = startY;
  let y = drawHead(startY);

  const finishBox = (endY: number) => {
    doc.rect(left, tableTop, right - left, endY - tableTop).lineWidth(1).strokeColor(RULE).stroke();
  };

  const ensureRoom = (height: number = rowHeight) => {
    if (y + height > bottom) {
      finishBox(y);
      addPage();
      tableTop = top;
      y = drawHead(top);
    }
  };

  card.subjects.forEach((subject, index) => {
    const count = lines.get(subject.id) ?? 1;
    ensureRoom(heightOf(count));
    y = drawRow(y, subject.name, subjectCells(card, subject), { band: index % 2 === 1, summary: false, lines: count });
  });

  // A heavier rule between the subjects and the summary.
  doc.moveTo(left, y).lineTo(right, y).lineWidth(1.2).strokeColor(RULE).stroke();
  for (const row of summaries) {
    ensureRoom();
    y = drawRow(y, row.label, row.cells, { band: true, summary: true });
  }

  finishBox(y);
  return y;
}

function drawKey(doc: PDFDocument, card: ReportCard, y: number, w: Wording) {
  const { left, right } = bounds(doc);
  const parts = [
    "Test: continuous assessment tests, quizzes and assignments during the term. Exam: the end-of-term examination.",
    `Each ${w.subject}'s maximum is its weight.`,
  ];
  if (card.showConduct) parts.push("Conduct is the term's discipline score, starting at 40.");
  if (card.subjects.some((subject) => subject.max === null)) {
    parts.push("Where a maximum changed during the year it shows as —; the annual Max adds up each term's own.");
  }
  parts.push("— : not available yet.");

  doc
    .font("Helvetica-Bold")
    .fontSize(SIZE)
    .fillColor(MUTED)
    .text("Key. ", left, y, { continued: true })
    .font("Helvetica")
    .text(parts.join(" "), { width: right - left });

  return doc.y;
}

/**
 * The words on the card: the class teacher's remark for each term on it, and
 * under them, across the page, the box with the head teacher's comment (and,
 * for the year, the decision). What was
 * typed in the app is printed, wrapping to at most three lines; what was not
 * is a ruled line to write on.
 *
 * With `draw` false nothing is drawn and only the height is worked out, so the
 * card can make room for it before the marks table is laid out.
 */
function drawRemarks(
  doc: PDFDocument,
  entry: { card: ReportCard; notes: CardNotes },
  level: string,
  y: number,
  spacing: Spacing,
  draw: boolean,
  w: Wording,
) {
  const { card, notes } = entry;
  const { left, right } = bounds(doc);
  const width = right - left;
  // Portrait (2026-11-09): the remarks and the box each take the full width,
  // one under the other.
  const remarksWidth = width;
  const boxLeft = left;
  const boxWidth = right - boxLeft;
  const lineGap = spacing.lineGap;
  const labelWidth = 62;

  doc.font("Helvetica").fontSize(SIZE);
  const lineHeight = doc.heightOfString("X");
  const textHeight = (text: string, textWidth: number) =>
    Math.min(doc.font("Helvetica").fontSize(SIZE).heightOfString(text, { width: textWidth }), 3 * lineHeight);

  /**
   * One row: a bold label, then the typed text or a ruled line. The label and
   * the text's first line sit where a handwritten line's would. Returns the
   * row's height.
   */
  const row = (
    x: number,
    top: number,
    rowWidth: number,
    label: string,
    text: string | null,
    options: { labelWidth?: number } = {},
    paint: boolean = draw,
  ) => {
    doc.font("Helvetica-Bold").fontSize(SIZE);
    const labelSpace = options.labelWidth ?? (label ? doc.widthOfString(label) + 6 : 0);
    const textLeft = x + labelSpace;
    const textWidth = rowWidth - labelSpace;
    const firstLine = top + lineGap - 11;
    const height = text ? Math.max(lineGap, lineGap - 11 + textHeight(text, textWidth) + 3) : lineGap;

    if (paint) {
      if (label) {
        // Measuring the text above switched fonts: the label is bold again here.
        doc
          .font("Helvetica-Bold")
          .fontSize(SIZE)
          .fillColor(INK)
          .text(label, x, firstLine, { width: labelSpace || rowWidth, lineBreak: false });
      }
      if (text) {
        doc
          .font("Helvetica")
          .fontSize(SIZE)
          .fillColor(INK)
          .text(text, textLeft, firstLine, { width: textWidth, height: 3 * lineHeight, ellipsis: true });
      } else {
        doc
          .moveTo(textLeft, top + lineGap)
          .lineTo(x + rowWidth, top + lineGap)
          .lineWidth(0.5)
          .strokeColor(GRID)
          .stroke();
      }
    }

    return height;
  };

  // First: the class teacher's remarks.
  if (draw) {
    doc
      .font("Helvetica-Bold")
      .fontSize(SIZE)
      .fillColor(NAVY)
      .text(`${w.ClassTeacher}'s remarks`, left, y, { width: remarksWidth, lineBreak: false });
  }

  // A line per term on the card: what was typed, or a ruled line.
  let rowTop = y + 14;
  card.terms.forEach((term, index) => {
    const remark = notes.terms[index]?.classTeacherRemark ?? null;
    rowTop += row(left, rowTop, remarksWidth, term.name, remark, { labelWidth: labelWidth });
  });
  const remarksEnd = rowTop;

  // Then, under them: the head teacher's box. Its rows are measured first and
  // drawn once the box's background is down.
  const inner = boxWidth - 14;
  const boxTop = remarksEnd + 10;
  let boxY = boxTop + 16;
  const boxRows: (() => void)[] = [];

  /** A labelled row in the box: typed text or a ruled line. */
  const boxRow = (label: string, text: string | null) => {
    const top = boxY;
    boxY += row(boxLeft + 7, top, inner, label, text, {}, false);
    boxRows.push(() => row(boxLeft + 7, top, inner, label, text, {}, true));
  };

  if (card.kind === "annual") {
    const average = `Annual average: ${percent(card.annual?.percentage ?? null)}`;
    const averageTop = boxY;
    boxY += lineGap;
    boxRows.push(() =>
      doc
        .font("Helvetica")
        .fontSize(SIZE)
        .fillColor(INK)
        .text(average, boxLeft + 7, averageTop + lineGap - 11, { width: inner, lineBreak: false }),
    );

    const decision = notes.year?.decision ?? null;
    if (decision) {
      // "Decision: PROMOTED to Primary 6", the headline a size up.
      const wording = decisionWording(decision, level);
      const top = boxY;
      boxY += lineGap;
      boxRows.push(() => {
        const label = "Decision:";
        doc.font("Helvetica-Bold").fontSize(SIZE).fillColor(INK);
        const labelEnd = boxLeft + 7 + doc.widthOfString(label) + 6;
        doc.text(label, boxLeft + 7, top + lineGap - 11, { lineBreak: false });
        doc
          .font("Helvetica-Bold")
          .fontSize(10.5)
          .fillColor(decision === "PROMOTED" ? NAVY : INK)
          .text(wording.headline, labelEnd, top + lineGap - 12, { lineBreak: false });
        if (wording.detail) {
          const detailLeft = labelEnd + doc.widthOfString(wording.headline) + 4;
          doc
            .font("Helvetica")
            .fontSize(SIZE)
            .fillColor(INK)
            .text(wording.detail, detailLeft, top + lineGap - 11, {
              width: boxLeft + boxWidth - 7 - detailLeft,
              height: SIZE + 2,
              lineBreak: false,
              ellipsis: true,
            });
        }
      });
    } else {
      boxRow("Decision:", null);
    }

    boxRow("Head teacher:", notes.year?.headTeacherComment ?? null);
  } else {
    // The card's own term: the last with figures.
    const comment = notes.terms[card.terms.length - 1]?.headTeacherComment ?? null;
    boxRow("Head teacher:", comment);
    // Left blank, a second line to write on.
    if (!comment) boxRow("", null);
  }

  const boxHeight = boxY - boxTop + 6;

  if (draw) {
    doc.rect(boxLeft, boxTop, boxWidth, boxHeight).fill(TINT);
    doc.rect(boxLeft, boxTop, boxWidth, boxHeight).lineWidth(1).strokeColor(RULE).stroke();
    doc
      .font("Helvetica-Bold")
      .fontSize(SIZE)
      .fillColor(NAVY)
      .text(card.kind === "annual" ? "End-of-year decision" : "Head teacher's comment", boxLeft + 7, boxTop + 6, {
        width: inner,
        lineBreak: false,
      });
    for (const drawRow of boxRows) drawRow();
  }

  return Math.max(remarksEnd, boxTop + boxHeight);
}

function drawSignatures(doc: PDFDocument, y: number, w: Wording) {
  const { left, right } = bounds(doc);
  const gap = 34;
  const width = (right - left - gap * 2) / 3;
  const labels = [w.ClassTeacher, "Head teacher (and school stamp)", "Parent / guardian"];

  labels.forEach((label, index) => {
    const x = left + index * (width + gap);
    doc.moveTo(x, y).lineTo(x + width, y).lineWidth(0.8).strokeColor(RULE).stroke();
    doc.font("Helvetica").fontSize(SIZE).fillColor(MUTED).text(label, x, y + 3, { width, lineBreak: false });
  });
}

/**
 * Written last, in the bottom margin of every page: PROVISIONAL while the
 * card's marks are missing. No "Printed ..." line: the user had it removed
 * (2026-12-16). The margin is dropped for the write so a footer in the gutter
 * does not start a page of its own.
 */
export function drawFooters(doc: PDFDocument, provisionalPages: boolean[]) {
  const range = doc.bufferedPageRange();

  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);

    const margin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;

    const { left, right } = bounds(doc);
    const y = doc.page.height - margin + 10;

    if (provisionalPages[i]) {
      doc
        .font("Helvetica-Bold")
        .fontSize(SIZE)
        .fillColor(PRINT_WARNING)
        .text("PROVISIONAL: some marks are not entered yet.", left, y, { width: (right - left) * 0.45, lineBreak: false });
    }

    doc.page.margins.bottom = margin;
  }
}
