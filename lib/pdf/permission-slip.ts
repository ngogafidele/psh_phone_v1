import PDFDocument from "pdfkit";

import { formatDateTime } from "@/lib/format";
import { SchoolCategory } from "@/lib/generated/prisma/enums";
import {
  MIN_PRINT_SIZE,
  PRINT_INK,
  PRINT_RULE,
  PRINT_SECONDARY,
} from "@/lib/pdf/print-style";
import { wordingFor, type Wording } from "@/lib/wording";

/**
 * One student's permission to leave, as a printable A5 slip.
 *
 * Server-only, like the roster PDF: PDFKit reaches for `fs` to load its font
 * metrics. Everything on it is read from the permission as recorded — the
 * slip is evidence of what was granted, so it never takes a value from the
 * request.
 *
 * The signature lines are for paper: who granted it, and the gate on the way
 * out and back. What the gate writes stays on the slip; the return the app
 * knows about is the one confirmed with "Returned".
 */

export type PermissionSlip = {
  /** Short, readable reference printed on the slip; the record's own id. */
  reference: string;
  school: { name: string; location: string };
  /** PNG bytes, or null to print the school's name alone. */
  logo: Buffer | null;
  student: { name: string; studentNumber: string; className: string | null };
  destination: string;
  reason: string;
  departsAt: Date;
  returnsBy: Date;
  grantedBy: string;
  grantedAt: Date;
  /** Set when the return has already been confirmed in the app. */
  returned: { at: Date; by: string | null } | null;
  printedAt: Date;
  /** The school's words for a class; General Education when omitted. */
  wording?: Wording;
};

// Inked for paper, not the screen palette: see print-style.ts.
const INK = PRINT_INK;
const MUTED = PRINT_SECONDARY;
const RULE = PRINT_RULE;

const MARGIN = 36;
const LOGO_SIZE = 44;
const LABEL_WIDTH = 78;

const MIN_ROW = 13;
const ROW_GAP = 6;
/** Tried in turn for the destination and reason, until the slip fits. */
const FREE_TEXT_SIZES = [10.5, 10, 9.5, MIN_PRINT_SIZE];

/**
 * From the rule above "Signatures" to the bottom of the last caption, as
 * drawn below (about 162pt), with a little to spare.
 */
const SIGNATURES_HEIGHT = 166;

export function buildPermissionSlipPdf(slip: PermissionSlip): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A5",
    margin: MARGIN,
    info: {
      Title: `Permission slip — ${slip.student.name}`,
      Author: slip.school.name,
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

  let y = drawHeader(doc, slip, left, right);
  y = drawDetails(doc, slip, left, right, y);
  drawSignatures(doc, slip, left, right, y);
  drawFooter(doc, slip, left, right);

  doc.end();

  return done;
}

function drawHeader(
  doc: PDFDocument,
  slip: PermissionSlip,
  left: number,
  right: number,
) {
  const top = doc.page.margins.top;
  let textLeft = left;

  if (slip.logo) {
    try {
      doc.image(slip.logo, left, top, {
        fit: [LOGO_SIZE, LOGO_SIZE],
        align: "center",
        valign: "center",
      });
      textLeft = left + LOGO_SIZE + 10;
    } catch {
      // An image PDFKit cannot read: the slip is still valid without it.
    }
  }

  const textWidth = right - textLeft;

  doc
    .font("Helvetica-Bold")
    .fontSize(13)
    .fillColor(INK)
    .text(slip.school.name, textLeft, top + 4, {
      width: textWidth,
      height: 32,
      ellipsis: true,
    });

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(MUTED)
    .text(slip.school.location, textLeft, doc.y + 1, {
      width: textWidth,
      lineBreak: false,
      ellipsis: true,
    });

  const rule = Math.max(top + LOGO_SIZE, doc.y) + 10;
  doc.moveTo(left, rule).lineTo(right, rule).lineWidth(1).strokeColor(RULE).stroke();

  doc
    .font("Helvetica-Bold")
    .fontSize(15)
    .fillColor(INK)
    .text("Permission to leave school", left, rule + 12, {
      width: right - left,
    });

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(MUTED)
    .text(
      `Ref. ${slip.reference}  ·  Granted ${formatDateTime(slip.grantedAt)}`,
      left,
      doc.y + 2,
      { width: right - left },
    );

  return doc.y + 14;
}

function drawDetails(
  doc: PDFDocument,
  slip: PermissionSlip,
  left: number,
  right: number,
  top: number,
) {
  // Only the free text wraps; everything else is one line.
  const rows: { label: string; value: string; wraps?: boolean }[] = [
    { label: "Student", value: slip.student.name },
    { label: "Student ID", value: slip.student.studentNumber },
    {
      label: (slip.wording ?? wordingFor({ category: SchoolCategory.GENERAL_EDUCATION })).Class,
      value: slip.student.className ?? "Not enrolled",
    },
    { label: "Going to", value: slip.destination, wraps: true },
    { label: "Reason", value: slip.reason, wraps: true },
    { label: "Leaves", value: formatDateTime(slip.departsAt) },
    { label: "Back by", value: formatDateTime(slip.returnsBy) },
    { label: "Granted by", value: slip.grantedBy },
  ];

  if (slip.returned) {
    rows.push({
      label: "Returned",
      value: `${formatDateTime(slip.returned.at)}${slip.returned.by ? ` · confirmed by ${slip.returned.by}` : ""}`,
    });
  }

  const valueLeft = left + LABEL_WIDTH;
  const valueWidth = right - valueLeft;

  // The whole destination and reason belong on the slip, and the signatures
  // must stay on its one page. So the free text takes the largest size at
  // which everything fits; only text beyond even the smallest is cut.
  const budget =
    doc.page.height - doc.page.margins.bottom - top - SIGNATURES_HEIGHT;

  const heightAt = (value: string, size: number) => {
    doc.font("Helvetica").fontSize(size);
    return Math.max(doc.heightOfString(value, { width: valueWidth }), MIN_ROW);
  };

  const totalAt = (size: number) =>
    rows.reduce(
      (sum, row) => sum + (row.wraps ? heightAt(row.value, size) : MIN_ROW) + ROW_GAP,
      0,
    );

  const freeTextSize =
    FREE_TEXT_SIZES.find((size) => totalAt(size) <= budget) ??
    FREE_TEXT_SIZES[FREE_TEXT_SIZES.length - 1]!;

  // Last resort: the wrapping rows share what room is left, in proportion.
  const overflow = totalAt(freeTextSize) - budget;
  const wrapping = rows.filter((row) => row.wraps);
  const wrappingHeight = wrapping.reduce(
    (sum, row) => sum + heightAt(row.value, freeTextSize),
    0,
  );
  const scale = overflow > 0 ? (wrappingHeight - overflow) / wrappingHeight : 1;

  let y = top;

  for (const row of rows) {
    doc
      .font("Helvetica-Bold")
      .fontSize(9.5)
      .fillColor(MUTED)
      .text(row.label, left, y + 1, { width: LABEL_WIDTH - 8, lineBreak: false });

    doc
      .font(row.label === "Student" ? "Helvetica-Bold" : "Helvetica")
      .fontSize(row.wraps ? freeTextSize : 10.5)
      .fillColor(INK)
      .text(row.value, valueLeft, y, {
        width: valueWidth,
        ellipsis: true,
        // A cap only when the text cannot all fit. Even a fraction of a point
        // under the measured height makes PDFKit drop the last line.
        ...(!row.wraps
          ? { lineBreak: false }
          : scale < 1
            ? { height: heightAt(row.value, freeTextSize) * scale + 0.5 }
            : {}),
      });

    y = Math.max(doc.y, y + MIN_ROW) + ROW_GAP;
  }

  return y;
}

/** Lines to sign by hand: the granter, then the gate on the way out and back. */
function drawSignatures(
  doc: PDFDocument,
  slip: PermissionSlip,
  left: number,
  right: number,
  top: number,
) {
  doc
    .moveTo(left, top)
    .lineTo(right, top)
    .lineWidth(1)
    .strokeColor(RULE)
    .stroke();

  doc
    .font("Helvetica-Bold")
    .fontSize(10)
    .fillColor(INK)
    .text("Signatures", left, top + 10);

  const width = right - left;
  const timeWidth = 84;
  const gap = 16;

  const blocks: { title: string; withTime: boolean }[] = [
    { title: `Granted by ${slip.grantedBy}`, withTime: false },
    { title: "Left school (gate)", withTime: true },
    { title: "Returned to school (gate)", withTime: true },
  ];

  let y = doc.y + 8;

  for (const block of blocks) {
    doc
      .font("Helvetica-Bold")
      .fontSize(9.5)
      .fillColor(MUTED)
      .text(block.title, left, y, { width, lineBreak: false, ellipsis: true });

    const line = y + 26;
    const signatureLeft = block.withTime ? left + timeWidth + gap : left;

    if (block.withTime) {
      signatureLine(doc, left, left + timeWidth, line, "Time");
    }

    signatureLine(doc, signatureLeft, right, line, "Signature");

    y = line + 20;
  }
}

function signatureLine(
  doc: PDFDocument,
  from: number,
  to: number,
  y: number,
  caption: string,
) {
  doc.moveTo(from, y).lineTo(to, y).lineWidth(1).strokeColor(INK).stroke();

  doc
    .font("Helvetica")
    .fontSize(MIN_PRINT_SIZE)
    .fillColor(MUTED)
    .text(caption, from, y + 3, { width: to - from, lineBreak: false });
}

function drawFooter(
  doc: PDFDocument,
  slip: PermissionSlip,
  left: number,
  right: number,
) {
  // Written into the bottom margin, as the roster's footers are: dropping the
  // margin for the write stops PDFKit starting a page for it.
  const bottom = doc.page.margins.bottom;
  doc.page.margins.bottom = 0;

  doc
    .font("Helvetica")
    .fontSize(MIN_PRINT_SIZE)
    .fillColor(MUTED)
    .text(
      `Times are Kigali time. Printed ${formatDateTime(slip.printedAt)}.`,
      left,
      doc.page.height - bottom + 10,
      { width: right - left, align: "center", lineBreak: false },
    );

  doc.page.margins.bottom = bottom;
}
