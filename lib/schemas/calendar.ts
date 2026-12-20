import { z } from "zod";

/**
 * A term's new dates in Settings (2026-11-09), as the date inputs send them:
 * "YYYY-MM-DD". Unlike the plain pattern used elsewhere, the date must exist
 * (no 31 February). Whether the dates fit the year and the other terms is
 * `termDatesProblem`, checked by the action against the database.
 */
const calendarDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, "That date does not exist.")
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

export const termDatesSchema = z
  .object({
    startDate: calendarDate,
    endDate: calendarDate,
  })
  .refine((value) => value.endDate >= value.startDate, {
    path: ["endDate"],
    message: "The end must be on or after the start.",
  });

export type TermDatesInput = z.infer<typeof termDatesSchema>;
