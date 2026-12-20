import { z } from "zod";

import { parseFrancs } from "../finance.ts";
import { MAX_INVOICE_LINES, MAX_INVOICE_TOTAL, invoiceTotal } from "../invoices.ts";

/**
 * An invoice as the invoice dialog sends it and its Server Actions read it
 * (System Monitors only). Dates arrive as "YYYY-MM-DD" from DateInput. The
 * lines arrive as one JSON field, `lines`, since there can be any number.
 * Errors on a line are keyed "lines.<index>.<field>" (`invoiceFieldErrors`).
 */

const date = (message: string) =>
  z
    .string({ message })
    .trim()
    .min(1, message)
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.");

const francs = z
  .string({ message: "Enter the price in francs." })
  .trim()
  .min(1, "Enter the price in francs.")
  .transform((text, context) => {
    const value = parseFrancs(text);
    if (value === null) {
      context.addIssue({ code: "custom", message: "Use whole francs, e.g. 150,000." });
      return z.NEVER;
    }
    return value;
  })
  .pipe(z.number().max(MAX_INVOICE_TOTAL, "That price is too large."));

const quantity = z
  .string({ message: "Enter how many." })
  .trim()
  .min(1, "Enter how many.")
  .regex(/^\d+$/, "Use a whole number.")
  .transform(Number)
  .pipe(z.number().min(1, "At least 1.").max(100_000, "That is too many."));

export const invoiceLineSchema = z.object({
  description: z
    .string({ message: "Say what it is for." })
    .trim()
    .min(2, "Say what it is for, e.g. Subscription, Term 1.")
    .max(120, "Keep it under 120 characters."),
  quantity,
  unitPrice: francs,
});

const lines = z
  .string()
  .transform((text, context) => {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      context.addIssue({ code: "custom", message: "Add at least one line." });
      return z.NEVER;
    }
  })
  .pipe(
    z
      .array(invoiceLineSchema, { message: "Add at least one line." })
      .min(1, "Add at least one line.")
      .max(MAX_INVOICE_LINES, `An invoice holds at most ${MAX_INVOICE_LINES} lines.`),
  );

export const invoiceSchema = z
  .object({
    schoolId: z.string({ message: "Choose a school." }).trim().min(1, "Choose a school."),
    /** Blank: not for a particular term. The action checks it is the school's. */
    termId: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value ? value : undefined)),
    issuedOn: date("Enter the date it is issued."),
    dueOn: date("Enter the date it is due."),
    notes: z
      .string()
      .trim()
      .max(300, "Keep the note under 300 characters.")
      .optional()
      .transform((value) => (value ? value : undefined)),
    lines,
  })
  .superRefine((invoice, context) => {
    if (invoice.dueOn < invoice.issuedOn) {
      context.addIssue({ code: "custom", path: ["dueOn"], message: "It cannot be due before it is issued." });
    }
    const total = invoiceTotal(invoice.lines);
    if (total < 1) {
      context.addIssue({ code: "custom", path: ["lines"], message: "The total must be at least RWF 1." });
    } else if (total > MAX_INVOICE_TOTAL) {
      context.addIssue({ code: "custom", path: ["lines"], message: "The total is too large." });
    }
  });

export type InvoiceInput = z.infer<typeof invoiceSchema>;

export const updateInvoiceSchema = invoiceSchema.and(z.object({ invoiceId: z.string().trim().min(1) }));

export const markPaidSchema = z.object({
  invoiceId: z.string().trim().min(1),
  paidOn: date("Enter the date it was paid."),
});

/**
 * Errors by field, a line's under "lines.<index>.<field>", where Zod's own
 * flatten would put every line's error under "lines".
 */
export function invoiceFieldErrors(error: z.ZodError<unknown>): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "form";
    (errors[key] ??= []).push(issue.message);
  }
  return errors;
}
