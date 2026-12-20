import PDFDocument from "pdfkit";

import { COMPANY } from "@/lib/company";
import { formatDate, formatNumber } from "@/lib/format";
import { lineAmount } from "@/lib/invoices";
import {
  MIN_PRINT_SIZE,
  PRINT_BAND,
  PRINT_INK,
  PRINT_RULE,
  PRINT_SECONDARY,
} from "@/lib/pdf/print-style";
import type { InvoiceForPdf } from "@/lib/queries/invoices";

/**
 * One invoice from Prime Systems Hub Ltd to a school, as an A4 page
 * (2026-12-02): the company's name, registered office, telephone and TIN; the
 * school billed; the number, dates and term; the lines and their total (no
 * tax wording, at the user's request; the company is not VAT-registered);
 * and how to pay. Titled "Invoice" only, as the user asked. The company's
 * logo heads it, and the Managing Director's signature and the company stamp
 * close it (2026-12-02; `InvoiceImages`, prepared by
 * scripts/invoice-images.mjs). A missing image is left out, never an error.
 *
 * While unpaid, a payment letter follows on a page of its own (2026-12-02,
 * the user's request, from an example invoice's content but in this
 * document's own style and words): addressed to the school, what is owed and
 * for what, how and by when to pay, signed and stamped. A paid invoice has no
 * letter, as there is nothing left to ask for.
 *
 * Many lines run onto a second page with the table's header repeated. Inked
 * for printing (print-style.ts). Server-only: PDFKit reaches for `fs`.
 */

const INK = PRINT_INK;
const MUTED = PRINT_SECONDARY;
const MARGIN = 48;
const BODY = 10;
const CELL_PAD = 5;

/** The table's columns, left to right; Description takes what is left. */
const COLUMNS = [
  { key: "no", header: "No.", width: 28, align: "left" },
  { key: "description", header: "Description", width: 0, align: "left" },
  { key: "quantity", header: "Qty", width: 40, align: "right" },
  { key: "unit", header: "Unit price (RWF)", width: 92, align: "right" },
  { key: "amount", header: "Amount (RWF)", width: 96, align: "right" },
] as const;

/** PNG bytes of each image, or null to leave it out. */
export type InvoiceImages = {
  logo: Buffer | null;
  signature: Buffer | null;
  stamp: Buffer | null;
};

const NO_IMAGES: InvoiceImages = { logo: null, signature: null, stamp: null };

/** The logo's height in the header; its width follows its proportions. */
const LOGO_HEIGHT = 64;
/** The signature's and the stamp's boxes at the foot. */
const SIGNATURE_BOX = [150, 52] as const;
const STAMP_BOX = [150, 90] as const;

export function buildInvoicePdf(invoice: InvoiceForPdf, images: InvoiceImages = NO_IMAGES): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margin: MARGIN,
    bufferPages: true,
    info: { Title: `Invoice ${invoice.number} — ${invoice.school.name}`, Author: COMPANY.name },
  });

  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;

  let y = drawHeader(doc, "Invoice", invoiceFacts(invoice), left, right, images.logo);
  y = drawBillTo(doc, invoice, left, right, y);
  y = drawLines(doc, invoice, left, right, y);
  y = drawNotes(doc, invoice, left, right, y);
  y = drawPayment(doc, invoice, left, right, y);
  drawSignOff(doc, left, y, images);
  if (!invoice.paidOn) drawPaymentLetter(doc, invoice, left, right, images);
  drawFooters(doc, left, right);

  doc.end();
  return done;
}

const bottomOf = (doc: PDFDocument) => doc.page.height - doc.page.margins.bottom;

function invoiceFacts(invoice: InvoiceForPdf): [string, string][] {
  const facts: [string, string][] = [
    ["Number", invoice.number],
    ["Issued", formatDate(invoice.issuedOn)],
    ["Due", formatDate(invoice.dueOn)],
  ];
  if (invoice.term) facts.push(["Term", invoice.term]);
  return facts;
}

/** The company's logo and details on the left, the title with its facts on the right. */
function drawHeader(
  doc: PDFDocument,
  title: string,
  facts: [string, string][],
  left: number,
  right: number,
  logo: Buffer | null,
) {
  const top = doc.page.margins.top;
  const half = (right - left) / 2;

  // The logo, then the company's details beside it.
  let textX = left;
  let logoBottom = top;
  if (logo) {
    const image = doc.openImage(logo);
    const width = (image.width / image.height) * LOGO_HEIGHT;
    doc.image(image, left, top, { height: LOGO_HEIGHT });
    textX = left + width + 14;
    logoBottom = top + LOGO_HEIGHT;
  }
  const textWidth = left + half + 20 - textX;

  doc.font("Helvetica-Bold").fontSize(16).fillColor(INK).text(COMPANY.name, textX, top + 2, { width: textWidth });
  doc.font("Helvetica").fontSize(MIN_PRINT_SIZE).fillColor(MUTED);
  doc.text(COMPANY.address, textX, doc.y + 4, { width: textWidth - 20 });
  doc.text(`Tel ${COMPANY.phone}`, textX, doc.y + 2, { width: textWidth });
  doc.text(`TIN ${COMPANY.tin}`, textX, doc.y + 2, { width: textWidth });
  const leftBottom = Math.max(doc.y, logoBottom);

  const rightX = left + half;
  doc.font("Helvetica-Bold").fontSize(22).fillColor(INK).text(title, rightX, top - 2, { width: half, align: "right" });

  let factY = doc.y + 6;
  for (const [label, value] of facts) {
    doc.font("Helvetica").fontSize(BODY).fillColor(MUTED).text(label, rightX, factY, { width: half - 150, align: "right" });
    doc.font("Helvetica-Bold").fontSize(BODY).fillColor(INK).text(value, right - 142, factY, { width: 142, align: "right" });
    factY = doc.y + 3;
  }

  const rule = Math.max(leftBottom, factY) + 12;
  doc.moveTo(left, rule).lineTo(right, rule).lineWidth(1).strokeColor(PRINT_RULE).stroke();
  return rule + 16;
}

/** Who is billed: the school, with whatever contact details it has given. */
function drawBillTo(doc: PDFDocument, invoice: InvoiceForPdf, left: number, right: number, top: number) {
  const width = (right - left) * 0.6;
  const { school } = invoice;

  doc.font("Helvetica-Bold").fontSize(MIN_PRINT_SIZE).fillColor(MUTED).text("BILL TO", left, top, { width });
  doc.font("Helvetica-Bold").fontSize(12).fillColor(INK).text(school.name, left, doc.y + 4, { width });
  doc.font("Helvetica").fontSize(BODY).fillColor(INK);
  for (const line of [school.location, school.postalAddress, school.phone ? `Tel ${school.phone}` : null, school.email]) {
    if (line) doc.text(line, left, doc.y + 2, { width });
  }
  const billBottom = doc.y;

  // Paid shows beside the school, in words: the copy may be printed in black.
  if (invoice.paidOn) {
    const boxWidth = 150;
    const x = right - boxWidth;
    doc.rect(x, top, boxWidth, 40).lineWidth(1.5).strokeColor(INK).stroke();
    doc.font("Helvetica-Bold").fontSize(14).fillColor(INK).text("PAID", x, top + 7, { width: boxWidth, align: "center" });
    doc
      .font("Helvetica")
      .fontSize(MIN_PRINT_SIZE)
      .fillColor(INK)
      .text(`on ${formatDate(invoice.paidOn)}`, x, doc.y + 1, { width: boxWidth, align: "center" });
    return Math.max(billBottom, top + 40) + 20;
  }

  return billBottom + 20;
}

function columnLayout(left: number, right: number) {
  const fixed = COLUMNS.reduce((sum, column) => sum + column.width, 0);
  let x = left;
  return COLUMNS.map((column) => {
    const width = column.width || right - left - fixed;
    const placed = { ...column, x, width };
    x += width;
    return placed;
  });
}

function drawTableHeader(doc: PDFDocument, columns: ReturnType<typeof columnLayout>, left: number, right: number, y: number) {
  const height = BODY + CELL_PAD * 2 + 2;
  doc.rect(left, y, right - left, height).fill(PRINT_BAND);
  doc.font("Helvetica-Bold").fontSize(MIN_PRINT_SIZE).fillColor(INK);
  for (const column of columns) {
    doc.text(column.header, column.x + CELL_PAD, y + CELL_PAD + 1, {
      width: column.width - CELL_PAD * 2,
      align: column.align,
      lineBreak: false,
    });
  }
  return y + height;
}

/** The lines, the table's header repeated on a new page, then the total. */
function drawLines(doc: PDFDocument, invoice: InvoiceForPdf, left: number, right: number, top: number) {
  const columns = columnLayout(left, right);
  const description = columns.find((column) => column.key === "description")!;
  let y = drawTableHeader(doc, columns, left, right, top);

  invoice.lines.forEach((line, index) => {
    doc.font("Helvetica").fontSize(BODY);
    const textHeight = doc.heightOfString(line.description, { width: description.width - CELL_PAD * 2 });
    const height = Math.max(textHeight, BODY) + CELL_PAD * 2;

    if (y + height > bottomOf(doc)) {
      doc.addPage();
      y = drawTableHeader(doc, columns, left, right, doc.page.margins.top);
      // The header leaves the font bold; the row is drawn in the regular face.
      doc.font("Helvetica").fontSize(BODY);
    }

    const values: Record<(typeof COLUMNS)[number]["key"], string> = {
      no: String(index + 1),
      description: line.description,
      quantity: formatNumber(line.quantity),
      unit: formatNumber(line.unitPrice),
      amount: formatNumber(lineAmount(line)),
    };

    doc.fillColor(INK);
    for (const column of columns) {
      doc.text(values[column.key], column.x + CELL_PAD, y + CELL_PAD, {
        width: column.width - CELL_PAD * 2,
        align: column.align,
      });
    }
    y += height;
    doc.moveTo(left, y).lineTo(right, y).lineWidth(0.5).strokeColor(PRINT_RULE).stroke();
  });

  // The total, kept with at least the last line's page.
  const totalHeight = 30;
  if (y + totalHeight > bottomOf(doc)) {
    doc.addPage();
    y = doc.page.margins.top;
  }
  const amount = columns.find((column) => column.key === "amount")!;
  doc.moveTo(left, y).lineTo(right, y).lineWidth(1.5).strokeColor(INK).stroke();
  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor(INK)
    .text("Total (RWF)", left, y + 9, { width: amount.x - left - CELL_PAD, align: "right" });
  doc.text(formatNumber(invoice.total), amount.x + CELL_PAD, y + 9, { width: amount.width - CELL_PAD * 2, align: "right" });

  return y + totalHeight + 10;
}

function drawNotes(doc: PDFDocument, invoice: InvoiceForPdf, left: number, right: number, top: number) {
  if (!invoice.notes) return top;
  const width = right - left;
  doc.font("Helvetica").fontSize(BODY);
  const height = doc.heightOfString(invoice.notes, { width }) + 20;

  let y = top;
  if (y + height > bottomOf(doc)) {
    doc.addPage();
    y = doc.page.margins.top;
  }
  doc.font("Helvetica-Bold").fontSize(MIN_PRINT_SIZE).fillColor(MUTED).text("NOTE", left, y, { width });
  doc.font("Helvetica").fontSize(BODY).fillColor(INK).text(invoice.notes, left, doc.y + 3, { width });
  return doc.y + 16;
}

/** Where and by when to pay, in a ruled box; the invoice number as the reference. */
function drawPayment(doc: PDFDocument, invoice: InvoiceForPdf, left: number, right: number, top: number) {
  const rows: [string, string][] = [
    ["Bank", COMPANY.bank.name],
    ["Account number", COMPANY.bank.account],
    ["Account name", COMPANY.bank.holder],
    ["Reference", invoice.number],
  ];
  const pad = 10;
  const rowHeight = BODY + 6;
  const height = pad * 2 + 16 + rows.length * rowHeight + 4;

  let y = top;
  if (y + height > bottomOf(doc)) {
    doc.addPage();
    y = doc.page.margins.top;
  }

  doc.rect(left, y, right - left, height).lineWidth(1).strokeColor(PRINT_RULE).stroke();
  const intro = invoice.paidOn
    ? `Paid on ${formatDate(invoice.paidOn)}. Thank you.`
    : `Please pay by ${formatDate(invoice.dueOn)}, by bank transfer to:`;
  doc.font("Helvetica-Bold").fontSize(BODY).fillColor(INK).text(intro, left + pad, y + pad, { width: right - left - pad * 2 });

  let rowY = y + pad + 18;
  for (const [label, value] of rows) {
    doc.font("Helvetica").fontSize(BODY).fillColor(MUTED).text(label, left + pad, rowY, { width: 110, lineBreak: false });
    doc.font("Helvetica-Bold").fontSize(BODY).fillColor(INK).text(value, left + pad + 115, rowY, {
      width: right - left - pad * 2 - 115,
      lineBreak: false,
    });
    rowY += rowHeight;
  }
  return y + height;
}

/**
 * The company's sign-off under the payment box: the Managing Director's
 * signature over a line and the title, the stamp beside it. Kept whole on one
 * page; left out when neither image is there.
 */
function drawSignOff(
  doc: PDFDocument,
  left: number,
  top: number,
  images: InvoiceImages,
  lead = `For ${COMPANY.name}`,
  /** The letter is signed off even with neither image; the invoice is not. */
  always = false,
) {
  if (!always && !images.signature && !images.stamp) return;

  const height = 18 + Math.max(SIGNATURE_BOX[1] + 30, STAMP_BOX[1]);
  let y = top + 22;
  if (y + height > bottomOf(doc)) {
    doc.addPage();
    y = doc.page.margins.top;
  }

  doc.font("Helvetica").fontSize(BODY).fillColor(MUTED).text(lead, left, y, { width: 240 });
  const signTop = y + 18;

  if (images.signature) {
    doc.image(images.signature, left, signTop, { fit: [...SIGNATURE_BOX], valign: "bottom" });
  }
  const lineY = signTop + SIGNATURE_BOX[1] + 4;
  doc.moveTo(left, lineY).lineTo(left + SIGNATURE_BOX[0] + 30, lineY).lineWidth(0.75).strokeColor(PRINT_RULE).stroke();
  doc.font("Helvetica-Bold").fontSize(BODY).fillColor(INK).text("Managing Director", left, lineY + 5, { width: 200 });

  if (images.stamp) {
    // Beside the signature, set a little low and tilted, as a stamp lands.
    const x = left + SIGNATURE_BOX[0] + 60;
    doc.save();
    doc.rotate(-4, { origin: [x + STAMP_BOX[0] / 2, signTop + STAMP_BOX[1] / 2] });
    doc.image(images.stamp, x, signTop, { fit: [...STAMP_BOX], align: "center", valign: "center" });
    doc.restore();
  }
}

/**
 * The payment letter, on a page of its own: the same letterhead, the school
 * as addressee, what is asked and why, a short list of what is billed, how
 * and by when to pay, and the Managing Director's signature and stamp.
 */
function drawPaymentLetter(
  doc: PDFDocument,
  invoice: InvoiceForPdf,
  left: number,
  right: number,
  images: InvoiceImages,
) {
  doc.addPage();
  const width = right - left;
  const facts: [string, string][] = [
    ["Date", formatDate(invoice.issuedOn)],
    ["Invoice", invoice.number],
  ];
  let y = drawHeader(doc, "Payment letter", facts, left, right, images.logo);

  // The addressee.
  const { school } = invoice;
  doc.font("Helvetica-Bold").fontSize(MIN_PRINT_SIZE).fillColor(MUTED).text("TO", left, y, { width });
  doc.font("Helvetica-Bold").fontSize(11).fillColor(INK).text(`The Head of ${school.name}`, left, doc.y + 4, { width });
  doc.font("Helvetica").fontSize(BODY).fillColor(INK);
  for (const line of [school.location, school.postalAddress]) {
    if (line) doc.text(line, left, doc.y + 2, { width });
  }
  y = doc.y + 18;

  const total = `RWF ${formatNumber(invoice.total)}`;
  const forWhat = invoice.term ? ` for ${invoice.term}` : "";
  doc
    .font("Helvetica-Bold")
    .fontSize(BODY + 1)
    .fillColor(INK)
    .text(`Subject: payment of invoice ${invoice.number}${forWhat}`, left, y, { width });
  y = doc.y + 12;

  const paragraph = (text: string, gap = 10) => {
    doc.font("Helvetica").fontSize(BODY + 0.5).fillColor(INK).text(text, left, y, { width, lineGap: 2 });
    y = doc.y + gap;
  };

  paragraph("Dear Sir or Madam,");
  paragraph(
    `${COMPANY.name} kindly asks ${school.name} to pay ${total} for the services ` +
      `set out in invoice ${invoice.number}${forWhat}, issued on ${formatDate(invoice.issuedOn)}:`,
    8,
  );

  // What is billed, one line each, then the total.
  const amountWidth = 110;
  for (const line of invoice.lines) {
    const label = line.quantity === 1 ? line.description : `${line.description} (${formatNumber(line.quantity)})`;
    doc.font("Helvetica").fontSize(BODY).fillColor(INK);
    const height = doc.heightOfString(label, { width: width - amountWidth - 24 });
    if (y + height > bottomOf(doc)) {
      doc.addPage();
      y = doc.page.margins.top;
    }
    doc.text(`•  ${label}`, left + 12, y, { width: width - amountWidth - 24 });
    doc.text(formatNumber(lineAmount(line)), right - amountWidth, y, { width: amountWidth, align: "right" });
    y += height + 4;
  }
  doc.moveTo(left + 12, y).lineTo(right, y).lineWidth(0.5).strokeColor(PRINT_RULE).stroke();
  y += 5;
  doc.font("Helvetica-Bold").fontSize(BODY).fillColor(INK).text("Total (RWF)", left + 12, y, {
    width: width - amountWidth - 24,
  });
  doc.text(formatNumber(invoice.total), right - amountWidth, y, { width: amountWidth, align: "right" });
  y = doc.y + 16;

  paragraph(
    `Please make the payment by ${formatDate(invoice.dueOn)}, by bank transfer to ${COMPANY.bank.name}, ` +
      `account number ${COMPANY.bank.account}, in the name of ${COMPANY.bank.holder}.`,
  );
  paragraph(
    `If anything on the invoice needs correcting, or for any question about it, please call us on ` +
      `${COMPANY.phone}.`,
  );
  paragraph("Thank you for your continued trust in Prime School Hub.", 4);

  drawSignOff(doc, left, y, images, "Yours faithfully,", true);
}

/** The company's line and "Page n of m", in the bottom margin of every page. */
function drawFooters(doc: PDFDocument, left: number, right: number) {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    // Writing in the margin must not start a new page.
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const y = doc.page.height - bottom + 16;

    doc
      .font("Helvetica")
      .fontSize(MIN_PRINT_SIZE)
      .fillColor(MUTED)
      .text(`${COMPANY.name} · TIN ${COMPANY.tin} · Tel ${COMPANY.phone}`, left, y, {
        width: (right - left) * 0.75,
        lineBreak: false,
        ellipsis: true,
      });
    doc.text(`Page ${i + 1} of ${range.count}`, left, y, { width: right - left, align: "right", lineBreak: false });

    doc.page.margins.bottom = bottom;
  }
}
