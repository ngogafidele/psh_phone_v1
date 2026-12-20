import { z } from "zod";

import { FINANCE_CATEGORY_VALUES, parseFrancs } from "../finance.ts";

/**
 * Shared by the finance dialogs on /system and their Server Actions (System
 * Monitors only). Dates arrive as "YYYY-MM-DD" from DateInput.
 */

/** Postgres INTEGER, which the columns are. */
const MAX_FRANCS = 2_000_000_000;

const amount = z
  .string({ message: "Enter the amount in francs." })
  .trim()
  .min(1, "Enter the amount in francs.")
  .transform((text, context) => {
    const value = parseFrancs(text);
    if (value === null) {
      context.addIssue({ code: "custom", message: "Use whole francs, e.g. 150,000." });
      return z.NEVER;
    }
    return value;
  })
  .pipe(
    z
      .number()
      .min(1, "The amount must be at least RWF 1.")
      .max(MAX_FRANCS, "That amount is too large."),
  );

const date = (message: string) =>
  z
    .string({ message })
    .trim()
    .min(1, message)
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.");

const category = z.enum(FINANCE_CATEGORY_VALUES, { message: "Choose what it is for." });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

export const costSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name the cost, e.g. Hosting.")
      .max(80, "Keep the name under 80 characters."),
    amount,
    frequency: z.enum(["ONE_TIME", "MONTHLY", "YEARLY"], { message: "Choose how often it is paid." }),
    category,
    startDate: date("Enter the date."),
    endDate: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value ? value : undefined))
      .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.").optional()),
    notes: optionalText(300),
  })
  .superRefine((cost, context) => {
    if (cost.frequency === "ONE_TIME" && cost.endDate) {
      context.addIssue({ code: "custom", path: ["endDate"], message: "A one-time cost has no end date." });
    }
    if (cost.endDate && cost.endDate < cost.startDate) {
      context.addIssue({ code: "custom", path: ["endDate"], message: "It cannot end before it starts." });
    }
  });

export type CostInput = z.infer<typeof costSchema>;

export const updateCostSchema = costSchema.and(z.object({ costId: z.string().trim().min(1) }));

export const revenueSchema = z.object({
  amount,
  category,
  receivedOn: date("Enter the date it was received."),
  description: z
    .string()
    .trim()
    .min(2, "Say what it was for, e.g. Subscription, Term 1.")
    .max(160, "Keep it under 160 characters."),
  /** Blank: not from a particular school. The action checks the school exists. */
  schoolId: optionalText(40),
});

export type RevenueInput = z.infer<typeof revenueSchema>;

export const updateRevenueSchema = revenueSchema.extend({ revenueId: z.string().trim().min(1) });

/**
 * A line of a period's budget. The period arrives as its slug
 * ("sep-dec-2026"); the action checks it can be budgeted. Only revenue may
 * name a school. The kind is fixed once the line exists, so an edit sends
 * none and the action reads it from the line.
 */
const budgetLineFields = {
  category,
  amount,
  description: z
    .string()
    .trim()
    .max(80, "Keep it under 80 characters.")
    .optional()
    .transform((value) => (value ? value : undefined)),
  /** Blank: no particular school. The action checks the school exists. */
  schoolId: optionalText(40),
};

export const budgetLineSchema = z
  .object({
    period: z.string().trim().min(1, "Choose a period."),
    kind: z.enum(["COST", "REVENUE"], { message: "Choose a cost or revenue." }),
    ...budgetLineFields,
  })
  .superRefine((line, context) => {
    if (line.kind === "COST" && line.schoolId) {
      context.addIssue({ code: "custom", path: ["schoolId"], message: "Only expected revenue names a school." });
    }
  });

export type BudgetLineInput = z.infer<typeof budgetLineSchema>;

export const updateBudgetLineSchema = z.object({
  lineId: z.string().trim().min(1),
  ...budgetLineFields,
});
