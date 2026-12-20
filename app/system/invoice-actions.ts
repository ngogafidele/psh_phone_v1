"use server";

import { revalidatePath } from "next/cache";

import { getSystemMonitor } from "@/lib/authz";
import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { kigaliIsoDate } from "@/lib/format";
import type { Prisma } from "@/lib/generated/prisma/client";
import { nextInvoiceSequence, readInvoiceSnapshot } from "@/lib/invoice-store";
import { formatInvoiceNumber, sameInvoice, type InvoiceSnapshot } from "@/lib/invoices";
import { getInvoiceHistory, type InvoiceChangeRow } from "@/lib/queries/invoices";
import {
  invoiceFieldErrors,
  invoiceSchema,
  markPaidSchema,
  updateInvoiceSchema,
  type InvoiceInput,
} from "@/lib/schemas/invoices";

/**
 * Invoices Prime Systems Hub gives schools (2026-12-02). System Monitors
 * only, checked in every action: each is a public endpoint. An invoice stays
 * editable (the user's choice), so every change writes a
 * `SystemInvoiceChange` with the invoice as it stood after, in the same
 * transaction. "Paid" is a status only: no revenue is recorded here.
 */

export type InvoiceResult =
  | { ok: true; number?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const MONITORS_ONLY = "Only a System Monitor can manage invoices.";
const NOT_FOUND = "That invoice was not found. It may have been removed.";
const CHANGED = "Someone else changed this invoice just now. Look again and retry.";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const json = (snapshot: InvoiceSnapshot) => snapshot as unknown as Prisma.InputJsonValue;

function done(number?: string): InvoiceResult {
  revalidatePath("/system/finances", "layout");
  return { ok: true, number };
}

/** Thrown inside a transaction to undo it; never leaves this file. */
class Rollback extends Error {
  constructor(readonly result: InvoiceResult) {
    super("rollback");
  }
}

/**
 * The school and term an invoice names, checked against the database: the
 * school must exist and the term must be that school's.
 */
async function resolveParties(input: InvoiceInput) {
  const school = await prisma.school.findUnique({ where: { id: input.schoolId }, select: { id: true } });
  if (!school) {
    return { ok: false as const, result: fieldError("schoolId", "Choose a school from the list.") };
  }
  if (!input.termId) return { ok: true as const, schoolId: school.id, termId: null };

  const term = await prisma.term.findFirst({ where: { id: input.termId, schoolId: school.id }, select: { id: true } });
  if (!term) return { ok: false as const, result: fieldError("termId", "Choose one of this school's terms.") };
  return { ok: true as const, schoolId: school.id, termId: term.id };
}

function fieldError(field: string, message: string): InvoiceResult {
  return { ok: false, error: "Check the highlighted fields.", fieldErrors: { [field]: [message] } };
}

function linesData(input: InvoiceInput) {
  return input.lines.map((line, index) => ({
    position: index + 1,
    description: line.description,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
  }));
}

export async function createInvoiceAction(formData: FormData): Promise<InvoiceResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };

  const parsed = invoiceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: "Check the highlighted fields.", fieldErrors: invoiceFieldErrors(parsed.error) };
  }
  const input = parsed.data;

  const parties = await resolveParties(input);
  if (!parties.ok) return parties.result;

  const year = Number(input.issuedOn.slice(0, 4));

  const number = await prisma.$transaction(async (tx) => {
    const sequence = await nextInvoiceSequence(tx, year);
    const invoice = await tx.systemInvoice.create({
      data: {
        schoolId: parties.schoolId,
        termId: parties.termId,
        termSchoolId: parties.termId ? parties.schoolId : null,
        year,
        sequence,
        issuedOn: day(input.issuedOn),
        dueOn: day(input.dueOn),
        notes: input.notes ?? null,
        createdById: monitor.id,
        updatedById: monitor.id,
        lines: { create: linesData(input) },
      },
      select: { id: true },
    });
    const snapshot = await readInvoiceSnapshot(tx, invoice.id);
    await tx.systemInvoiceChange.create({
      data: { invoiceId: invoice.id, action: "CREATED", snapshot: json(snapshot!), changedById: monitor.id },
    });
    return formatInvoiceNumber(year, sequence);
  }, TRANSACTION_OPTIONS);

  return done(number);
}

/**
 * Everything but the number, which stays as first given, even when the issue
 * date moves to another year. Conditional on the invoice being as it was read,
 * so two monitors editing at once cannot each believe their change stands. An
 * edit that changes nothing is refused and writes nothing.
 */
export async function updateInvoiceAction(formData: FormData): Promise<InvoiceResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };

  const parsed = updateInvoiceSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: "Check the highlighted fields.", fieldErrors: invoiceFieldErrors(parsed.error) };
  }
  const input = parsed.data;

  const invoice = await prisma.systemInvoice.findFirst({
    where: { id: input.invoiceId, deletedAt: null },
    select: { id: true, updatedAt: true },
  });
  if (!invoice) return { ok: false, error: NOT_FOUND };

  const parties = await resolveParties(input);
  if (!parties.ok) return parties.result;

  try {
    await prisma.$transaction(async (tx) => {
      const before = await readInvoiceSnapshot(tx, invoice.id);

      const { count } = await tx.systemInvoice.updateMany({
        where: { id: invoice.id, deletedAt: null, updatedAt: invoice.updatedAt },
        data: {
          schoolId: parties.schoolId,
          termId: parties.termId,
          termSchoolId: parties.termId ? parties.schoolId : null,
          issuedOn: day(input.issuedOn),
          dueOn: day(input.dueOn),
          notes: input.notes ?? null,
          updatedById: monitor.id,
        },
      });
      if (count === 0) throw new Rollback({ ok: false, error: CHANGED });

      await tx.systemInvoiceLine.deleteMany({ where: { invoiceId: invoice.id } });
      await tx.systemInvoiceLine.createMany({
        data: linesData(input).map((line) => ({ ...line, invoiceId: invoice.id })),
      });

      const after = await readInvoiceSnapshot(tx, invoice.id);
      if (before && after && sameInvoice(before, after)) {
        throw new Rollback({ ok: false, error: "Nothing was changed." });
      }
      await tx.systemInvoiceChange.create({
        data: { invoiceId: invoice.id, action: "UPDATED", snapshot: json(after!), changedById: monitor.id },
      });
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    if (error instanceof Rollback) return error.result;
    throw error;
  }

  return done();
}

/**
 * Marks an unpaid invoice paid on a day not in the future. To change the
 * date, undo and mark it again; each is kept in the history.
 */
export async function markInvoicePaidAction(formData: FormData): Promise<InvoiceResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };

  const parsed = markPaidSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: "Check the highlighted fields.", fieldErrors: invoiceFieldErrors(parsed.error) };
  }
  if (parsed.data.paidOn > kigaliIsoDate()) return fieldError("paidOn", "The date cannot be in the future.");

  return changePayment(parsed.data.invoiceId, monitor.id, day(parsed.data.paidOn));
}

export async function undoInvoicePaidAction(invoiceId: string): Promise<InvoiceResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };
  if (typeof invoiceId !== "string" || invoiceId.length === 0) return { ok: false, error: NOT_FOUND };

  return changePayment(invoiceId, monitor.id, null);
}

/** Paid (a date) or unpaid (null), only from the other state, with its history row. */
async function changePayment(invoiceId: string, monitorId: string, paidOn: Date | null): Promise<InvoiceResult> {
  const changed = await prisma.$transaction(async (tx) => {
    const { count } = await tx.systemInvoice.updateMany({
      where: { id: invoiceId, deletedAt: null, paidOn: paidOn ? null : { not: null } },
      data: paidOn
        ? { paidOn, paidMarkedById: monitorId, updatedById: monitorId }
        : { paidOn: null, paidMarkedById: null, updatedById: monitorId },
    });
    if (count === 0) return false;
    const snapshot = await readInvoiceSnapshot(tx, invoiceId);
    await tx.systemInvoiceChange.create({
      data: { invoiceId, action: paidOn ? "PAID" : "UNPAID", snapshot: json(snapshot!), changedById: monitorId },
    });
    return true;
  }, TRANSACTION_OPTIONS);

  if (!changed) {
    return { ok: false, error: paidOn ? "This invoice is already paid, or was removed." : "This invoice is not marked paid, or was removed." };
  }
  return done();
}

/** Removed softly: kept with who removed it and when, its number never reused. */
export async function removeInvoiceAction(invoiceId: string): Promise<InvoiceResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };
  if (typeof invoiceId !== "string" || invoiceId.length === 0) return { ok: false, error: NOT_FOUND };

  const removed = await prisma.$transaction(async (tx) => {
    const { count } = await tx.systemInvoice.updateMany({
      where: { id: invoiceId, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: monitor.id },
    });
    if (count === 0) return false;
    const snapshot = await readInvoiceSnapshot(tx, invoiceId);
    await tx.systemInvoiceChange.create({
      data: { invoiceId, action: "REMOVED", snapshot: json(snapshot!), changedById: monitor.id },
    });
    return true;
  }, TRANSACTION_OPTIONS);

  if (!removed) return { ok: false, error: NOT_FOUND };
  return done();
}

/** An invoice's history for its History dialog, read when the dialog opens. */
export async function invoiceHistoryAction(
  invoiceId: string,
): Promise<{ ok: true; history: InvoiceChangeRow[] } | { ok: false; error: string }> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };
  if (typeof invoiceId !== "string" || invoiceId.length === 0) return { ok: false, error: NOT_FOUND };

  return { ok: true, history: await getInvoiceHistory(invoiceId) };
}
