import "server-only";

import { prisma } from "@/lib/db";
import { kigaliIsoDate } from "@/lib/format";
import {
  describeChange,
  formatInvoiceNumber,
  invoiceStatus,
  invoiceTotal,
  isoDay,
  termLabel,
  type InvoiceLineValues,
  type InvoiceSnapshot,
  type InvoiceStatus,
} from "@/lib/invoices";

/**
 * Reads for the invoices Prime Systems Hub gives schools (2026-12-02).
 * Callers of the unscoped reads must have cleared `requireSystemMonitor` (or
 * `getSystemMonitor`): they read every school's invoices. The school's own
 * view (`listSchoolInvoices`, and `findInvoiceForPdf` with a school) takes
 * the school `requireSchoolAdmin`/`getSchoolAccess` resolved, never an id
 * from the URL. Removed invoices are left out everywhere. Totals and statuses
 * are worked out here from the lines and dates.
 */

export type InvoiceRow = {
  id: string;
  number: string;
  school: { id: string; name: string };
  term: { id: string; label: string } | null;
  issuedOn: Date;
  dueOn: Date;
  notes: string | null;
  lines: InvoiceLineValues[];
  total: number;
  status: InvoiceStatus;
  paidOn: Date | null;
  paidMarkedBy: string | null;
  updatedBy: string;
  updatedAt: Date;
};

export type InvoiceFigures = { count: number; total: number };

export type InvoiceList = {
  invoices: InvoiceRow[];
  /** Of the school chosen (or all), whatever the status filter. */
  outstanding: InvoiceFigures;
  overdue: InvoiceFigures;
  paid: InvoiceFigures;
  /** Whether any invoice exists at all, so an empty filter is told apart from none yet. */
  anyInvoices: boolean;
};

export const INVOICE_STATUS_FILTERS = ["outstanding", "overdue", "paid"] as const;
export type InvoiceStatusFilter = (typeof INVOICE_STATUS_FILTERS)[number];

const figures = (rows: InvoiceRow[]): InvoiceFigures => ({
  count: rows.length,
  total: rows.reduce((sum, row) => sum + row.total, 0),
});

export async function listInvoices(
  filter: { schoolId?: string; status?: InvoiceStatusFilter },
  now: Date = new Date(),
): Promise<InvoiceList> {
  const today = kigaliIsoDate(now);

  const [records, anyInvoices] = await Promise.all([
    prisma.systemInvoice.findMany({
      where: { deletedAt: null, ...(filter.schoolId ? { schoolId: filter.schoolId } : {}) },
      orderBy: [{ year: "desc" }, { sequence: "desc" }],
      select: {
        id: true,
        year: true,
        sequence: true,
        issuedOn: true,
        dueOn: true,
        notes: true,
        paidOn: true,
        updatedAt: true,
        school: { select: { id: true, name: true } },
        term: { select: { id: true, name: true, academicYear: { select: { name: true } } } },
        lines: { orderBy: { position: "asc" }, select: { description: true, quantity: true, unitPrice: true } },
        paidMarkedBy: { select: { name: true } },
        updatedBy: { select: { name: true } },
      },
    }),
    prisma.systemInvoice.count({ where: { deletedAt: null } }).then((count) => count > 0),
  ]);

  const rows: InvoiceRow[] = records.map((invoice) => ({
    id: invoice.id,
    number: formatInvoiceNumber(invoice.year, invoice.sequence),
    school: invoice.school,
    term: invoice.term ? { id: invoice.term.id, label: termLabel(invoice.term) } : null,
    issuedOn: invoice.issuedOn,
    dueOn: invoice.dueOn,
    notes: invoice.notes,
    lines: invoice.lines,
    total: invoiceTotal(invoice.lines),
    status: invoiceStatus(invoice, today),
    paidOn: invoice.paidOn,
    paidMarkedBy: invoice.paidMarkedBy?.name ?? null,
    updatedBy: invoice.updatedBy.name,
    updatedAt: invoice.updatedAt,
  }));

  const unpaid = rows.filter((row) => row.status !== "PAID");
  const overdue = rows.filter((row) => row.status === "OVERDUE");
  const paid = rows.filter((row) => row.status === "PAID");

  const shown =
    filter.status === "outstanding" ? unpaid : filter.status === "overdue" ? overdue : filter.status === "paid" ? paid : rows;

  return {
    invoices: shown,
    outstanding: figures(unpaid),
    overdue: figures(overdue),
    paid: figures(paid),
    anyInvoices,
  };
}

export type SchoolInvoiceRow = {
  id: string;
  number: string;
  term: string | null;
  issuedOn: Date;
  dueOn: Date;
  lineCount: number;
  firstLine: string | null;
  total: number;
  status: InvoiceStatus;
  paidOn: Date | null;
};

export type SchoolInvoices = {
  invoices: SchoolInvoiceRow[];
  outstanding: InvoiceFigures;
  overdue: InvoiceFigures;
};

/**
 * One school's invoices for its Settings page (stage 2, 2026-12-02), newest
 * first: what it was billed, when it is due and whether it is paid. Nothing
 * about who in Prime Systems Hub made, changed or marked it.
 */
export async function listSchoolInvoices(schoolId: string, now: Date = new Date()): Promise<SchoolInvoices> {
  const today = kigaliIsoDate(now);

  const records = await prisma.systemInvoice.findMany({
    where: { schoolId, deletedAt: null },
    orderBy: [{ year: "desc" }, { sequence: "desc" }],
    select: {
      id: true,
      year: true,
      sequence: true,
      issuedOn: true,
      dueOn: true,
      paidOn: true,
      term: { select: { name: true, academicYear: { select: { name: true } } } },
      lines: { orderBy: { position: "asc" }, select: { description: true, quantity: true, unitPrice: true } },
    },
  });

  const invoices: SchoolInvoiceRow[] = records.map((invoice) => ({
    id: invoice.id,
    number: formatInvoiceNumber(invoice.year, invoice.sequence),
    term: invoice.term ? termLabel(invoice.term) : null,
    issuedOn: invoice.issuedOn,
    dueOn: invoice.dueOn,
    lineCount: invoice.lines.length,
    firstLine: invoice.lines[0]?.description ?? null,
    total: invoiceTotal(invoice.lines),
    status: invoiceStatus(invoice, today),
    paidOn: invoice.paidOn,
  }));

  const sum = (rows: SchoolInvoiceRow[]): InvoiceFigures => ({
    count: rows.length,
    total: rows.reduce((total, row) => total + row.total, 0),
  });

  return {
    invoices,
    outstanding: sum(invoices.filter((row) => row.status !== "PAID")),
    overdue: sum(invoices.filter((row) => row.status === "OVERDUE")),
  };
}

export type InvoiceTermOption = { id: string; label: string; isCurrent: boolean };

/**
 * What the invoice dialog offers: every school, and each school's terms,
 * newest first, so an invoice can name the term it is for.
 */
export async function getInvoiceFormOptions() {
  const [schools, terms] = await Promise.all([
    prisma.school.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.term.findMany({
      orderBy: [{ startDate: "desc" }],
      select: { id: true, schoolId: true, name: true, isCurrent: true, academicYear: { select: { name: true } } },
    }),
  ]);

  const termsBySchool: Record<string, InvoiceTermOption[]> = {};
  for (const term of terms) {
    (termsBySchool[term.schoolId] ??= []).push({ id: term.id, label: termLabel(term), isCurrent: term.isCurrent });
  }

  return { schools, termsBySchool };
}

export type InvoiceForPdf = {
  number: string;
  school: {
    name: string;
    location: string;
    postalAddress: string | null;
    phone: string | null;
    email: string | null;
  };
  term: string | null;
  issuedOn: Date;
  dueOn: Date;
  notes: string | null;
  lines: InvoiceLineValues[];
  total: number;
  paidOn: Date | null;
};

/**
 * One invoice as its PDF prints it, or null when there is none (or it was
 * removed). With `schoolId`, only that school's invoice is found, so another
 * school's id reads as missing.
 */
export async function findInvoiceForPdf(invoiceId: string, schoolId?: string): Promise<InvoiceForPdf | null> {
  const invoice = await prisma.systemInvoice.findFirst({
    where: { id: invoiceId, deletedAt: null, ...(schoolId ? { schoolId } : {}) },
    select: {
      year: true,
      sequence: true,
      issuedOn: true,
      dueOn: true,
      notes: true,
      paidOn: true,
      school: { select: { name: true, location: true, postalAddress: true, phone: true, email: true } },
      term: { select: { name: true, academicYear: { select: { name: true } } } },
      lines: { orderBy: { position: "asc" }, select: { description: true, quantity: true, unitPrice: true } },
    },
  });
  if (!invoice) return null;

  return {
    number: formatInvoiceNumber(invoice.year, invoice.sequence),
    school: invoice.school,
    term: invoice.term ? termLabel(invoice.term) : null,
    issuedOn: invoice.issuedOn,
    dueOn: invoice.dueOn,
    notes: invoice.notes,
    lines: invoice.lines,
    total: invoiceTotal(invoice.lines),
    paidOn: invoice.paidOn,
  };
}

export type InvoiceChangeRow = {
  id: string;
  action: "CREATED" | "UPDATED" | "PAID" | "UNPAID" | "REMOVED";
  changedAt: string;
  changedBy: string;
  /** What this change altered, in words; empty for the creation. */
  changes: string[];
  /** The total after the change. */
  total: number;
  lineCount: number;
};

/** How many changes the history dialog lists, newest first. */
export const INVOICE_HISTORY_LIMIT = 100;

/**
 * An invoice's history, newest first, each change described against the one
 * before it. Removed invoices still have one, though nothing lists them yet.
 */
export async function getInvoiceHistory(invoiceId: string): Promise<InvoiceChangeRow[]> {
  const changes = await prisma.systemInvoiceChange.findMany({
    where: { invoiceId },
    orderBy: [{ changedAt: "asc" }, { id: "asc" }],
    select: { id: true, action: true, snapshot: true, changedAt: true, changedBy: { select: { name: true } } },
  });

  let before: InvoiceSnapshot | null = null;
  const rows: InvoiceChangeRow[] = [];
  for (const change of changes) {
    const after = change.snapshot as unknown as InvoiceSnapshot;
    rows.push({
      id: change.id,
      action: change.action,
      // A string, as it crosses to the client through a Server Action.
      changedAt: change.changedAt.toISOString(),
      changedBy: change.changedBy.name,
      changes: describeChange(before, after),
      total: after.total,
      lineCount: after.lines.length,
    });
    before = after;
  }

  return rows.reverse().slice(0, INVOICE_HISTORY_LIMIT);
}

/** The invoice's values as the edit dialog starts from them. */
export function invoiceFormValues(row: InvoiceRow) {
  return {
    id: row.id,
    number: row.number,
    schoolId: row.school.id,
    termId: row.term?.id ?? null,
    issuedOn: isoDay(row.issuedOn),
    dueOn: isoDay(row.dueOn),
    notes: row.notes,
    lines: row.lines,
  };
}

export type InvoiceFormValues = ReturnType<typeof invoiceFormValues>;
