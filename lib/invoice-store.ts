// Relative imports, and the Prisma client passed in, so
// `prisma/verify-invoices.mts` runs the very numbering and snapshot code the
// Server Actions use.
import type { Prisma } from "./generated/prisma/client.ts";
import { MAX_INVOICE_LINES, invoiceTotal, isoDay, termLabel, type InvoiceSnapshot } from "./invoices.ts";

/** Advisory-lock namespace for numbering invoices (one lock per year). */
export const INVOICE_NUMBER_LOCK = 881_202;

/**
 * The next number in `year`, under a transaction-scoped advisory lock, so two
 * monitors issuing at once get consecutive numbers rather than one refused.
 * Removed invoices count: a number is never given twice. The unique index on
 * (year, sequence) still stands behind it.
 */
export async function nextInvoiceSequence(tx: Prisma.TransactionClient, year: number): Promise<number> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${INVOICE_NUMBER_LOCK}::int, ${year}::int)`;
  const latest = await tx.systemInvoice.aggregate({ where: { year }, _max: { sequence: true } });
  return (latest._max.sequence ?? 0) + 1;
}

/**
 * The invoice as it stands, for its history (`SystemInvoiceChange.snapshot`).
 * Read inside the transaction that changed it, so the snapshot is exactly
 * what was written. Null for an invoice that does not exist.
 */
export async function readInvoiceSnapshot(
  tx: Prisma.TransactionClient,
  invoiceId: string,
): Promise<InvoiceSnapshot | null> {
  const invoice = await tx.systemInvoice.findUnique({
    where: { id: invoiceId },
    select: {
      issuedOn: true,
      dueOn: true,
      notes: true,
      paidOn: true,
      school: { select: { id: true, name: true } },
      term: { select: { id: true, name: true, academicYear: { select: { name: true } } } },
      lines: {
        orderBy: { position: "asc" },
        take: MAX_INVOICE_LINES,
        select: { description: true, quantity: true, unitPrice: true },
      },
    },
  });
  if (!invoice) return null;

  return {
    school: invoice.school,
    term: invoice.term ? { id: invoice.term.id, label: termLabel(invoice.term) } : null,
    issuedOn: isoDay(invoice.issuedOn),
    dueOn: isoDay(invoice.dueOn),
    notes: invoice.notes,
    lines: invoice.lines,
    total: invoiceTotal(invoice.lines),
    paidOn: invoice.paidOn ? isoDay(invoice.paidOn) : null,
  };
}
