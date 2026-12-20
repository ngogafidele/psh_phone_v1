/**
 * Invoices Prime Systems Hub gives schools (2026-12-02), the parts that are
 * arithmetic and wording: numbers, totals, the derived status, and what each
 * change in an invoice's history altered. Pure, with no imports, so unit tests
 * and verify scripts run it under plain node.
 *
 * Decided with the user: amounts are typed on each invoice, "paid" is a status
 * only (revenue is recorded by hand), and an invoice stays editable with every
 * change kept.
 */

/** The Service Agreement (B3): a school pays within thirty days of the invoice. */
export const PAYMENT_DAYS = 30;

export const MAX_INVOICE_LINES = 20;

/** Postgres INTEGER, which the prices are; a total is held to it too. */
export const MAX_INVOICE_TOTAL = 2_000_000_000;

/** "INV-2026-0001": the calendar year it was first issued, then its place. */
export function formatInvoiceNumber(year: number, sequence: number) {
  return `INV-${year}-${String(sequence).padStart(4, "0")}`;
}

export type InvoiceLineValues = {
  description: string;
  quantity: number;
  unitPrice: number;
};

export function lineAmount(line: Pick<InvoiceLineValues, "quantity" | "unitPrice">) {
  return line.quantity * line.unitPrice;
}

export function invoiceTotal(lines: readonly Pick<InvoiceLineValues, "quantity" | "unitPrice">[]) {
  return lines.reduce((sum, line) => sum + lineAmount(line), 0);
}

export type InvoiceStatus = "PAID" | "OVERDUE" | "UNPAID";

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  UNPAID: "Unpaid",
  OVERDUE: "Overdue",
  PAID: "Paid",
};

/** "YYYY-MM-DD" of a date stored at UTC midnight. */
export function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Paid once someone marks it so; otherwise Overdue from the day after it was
 * due, in Kigali (`today` is Kigali's "YYYY-MM-DD"). Never stored.
 */
export function invoiceStatus(invoice: { dueOn: Date; paidOn: Date | null }, today: string): InvoiceStatus {
  if (invoice.paidOn) return "PAID";
  return today > isoDay(invoice.dueOn) ? "OVERDUE" : "UNPAID";
}

/** A day `days` after "YYYY-MM-DD", as "YYYY-MM-DD". */
export function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDay(date);
}

/**
 * An invoice as it stood after a change, kept in `SystemInvoiceChange`. The
 * school and term are kept by name as well, so the history still reads after
 * either is renamed. Dates are "YYYY-MM-DD".
 */
export type InvoiceSnapshot = {
  school: { id: string; name: string };
  term: { id: string; label: string } | null;
  issuedOn: string;
  dueOn: string;
  notes: string | null;
  lines: InvoiceLineValues[];
  total: number;
  paidOn: string | null;
};

const francs = (value: number) => `RWF ${new Intl.NumberFormat("en-GB").format(value)}`;

const shortDate = (iso: string) => {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
};

function lineText(line: InvoiceLineValues) {
  return line.quantity === 1
    ? `${line.description}, ${francs(line.unitPrice)}`
    : `${line.description}, ${line.quantity} × ${francs(line.unitPrice)}`;
}

/**
 * What a change altered, in words, from the invoice before it to after it:
 * "Due date 01/01/2027 → 15/01/2027". A creation lists nothing (it is shown
 * whole); a payment change names the date.
 */
export function describeChange(before: InvoiceSnapshot | null, after: InvoiceSnapshot): string[] {
  if (!before) return [];

  const changes: string[] = [];

  if (before.school.id !== after.school.id) changes.push(`School ${before.school.name} → ${after.school.name}`);
  if ((before.term?.id ?? null) !== (after.term?.id ?? null)) {
    changes.push(`Term ${before.term?.label ?? "none"} → ${after.term?.label ?? "none"}`);
  }
  if (before.issuedOn !== after.issuedOn) {
    changes.push(`Issue date ${shortDate(before.issuedOn)} → ${shortDate(after.issuedOn)}`);
  }
  if (before.dueOn !== after.dueOn) changes.push(`Due date ${shortDate(before.dueOn)} → ${shortDate(after.dueOn)}`);
  if ((before.notes ?? "") !== (after.notes ?? "")) {
    changes.push(after.notes ? `Note: "${after.notes}"` : "Note removed");
  }

  const beforeLines = before.lines.map(lineText);
  const afterLines = after.lines.map(lineText);
  if (beforeLines.join("\n") !== afterLines.join("\n")) {
    for (const text of beforeLines) if (!afterLines.includes(text)) changes.push(`Line removed: ${text}`);
    for (const text of afterLines) if (!beforeLines.includes(text)) changes.push(`Line added: ${text}`);
    // The same lines in another order, or one repeated a different number of times.
    if (changes.every((change) => !change.startsWith("Line "))) changes.push("Lines changed");
  }
  if (before.total !== after.total) changes.push(`Total ${francs(before.total)} → ${francs(after.total)}`);

  if ((before.paidOn ?? null) !== (after.paidOn ?? null)) {
    if (after.paidOn && before.paidOn) {
      changes.push(`Paid on ${shortDate(before.paidOn)} → ${shortDate(after.paidOn)}`);
    } else if (after.paidOn) {
      changes.push(`Paid on ${shortDate(after.paidOn)}`);
    } else {
      changes.push(`No longer paid (was ${shortDate(before.paidOn!)})`);
    }
  }

  return changes;
}

/** Whether two snapshots say the same, so an edit that changes nothing is refused. */
export function sameInvoice(a: InvoiceSnapshot, b: InvoiceSnapshot) {
  return describeChange(a, b).length === 0;
}

/** "Term 1, 2026-2027". */
export function termLabel(term: { name: string; academicYear: { name: string } }) {
  return `${term.name}, ${term.academicYear.name}`;
}
