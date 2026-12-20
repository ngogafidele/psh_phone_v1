import { z } from "zod";

// Relative rather than the "@/" alias so this pure-validation module can also
// be imported by the unit tests, which run under plain node.
import {
  BREAK_MINUTES_MAX,
  BREAK_MINUTES_MIN,
  BREAK_NAME_MAX,
  BREAKS_MAX,
  PERIOD_MINUTES_MAX,
  PERIOD_MINUTES_MIN,
  PERIODS_MAX,
  PERIODS_MIN,
  planProblems,
  type SchedulePlan,
} from "../bell-schedule.ts";

/**
 * A section's bell schedule as the form sends it and the action re-checks it.
 * The school, section and academic year are never part of it: the action
 * works them out from the URL's section key and the school's current year.
 */

const wholeNumber = (min: number, max: number, what: string) =>
  z
    .number({ error: `Enter ${what}.` })
    .int(`Enter ${what} as a whole number.`)
    .min(min, `${what[0].toUpperCase()}${what.slice(1)} must be at least ${min}.`)
    .max(max, `${what[0].toUpperCase()}${what.slice(1)} must be at most ${max}.`);

const breakSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the break a name, such as Lunch.")
    .max(BREAK_NAME_MAX, `At most ${BREAK_NAME_MAX} characters.`),
  afterPeriod: wholeNumber(1, PERIODS_MAX - 1, "the period it follows"),
  minutes: wholeNumber(BREAK_MINUTES_MIN, BREAK_MINUTES_MAX, "its length in minutes"),
});

const daySchema = z.object({
  startMinute: z
    .number({ error: "Enter a start time." })
    .int("Enter a start time.")
    .min(0, "Enter a start time.")
    .max(24 * 60 - 1, "Enter a start time."),
  periods: wholeNumber(PERIODS_MIN, PERIODS_MAX, "the number of periods"),
  breaks: z.array(breakSchema).max(BREAKS_MAX, `At most ${BREAKS_MAX} breaks in a day.`),
});

export const bellScheduleSchema = z
  .object({
    periodMinutes: wholeNumber(PERIOD_MINUTES_MIN, PERIOD_MINUTES_MAX, "the period length"),
    teachingDays: z
      .array(z.number().int().min(1).max(6))
      .min(1, "Choose at least one teaching day."),
    usual: daySchema,
    changedDays: z.array(
      z.object({ weekday: z.number().int().min(1).max(6), day: daySchema }),
    ),
  })
  .superRefine((plan, context) => {
    for (const problem of planProblems(plan as SchedulePlan)) {
      context.addIssue({ code: "custom", path: problem.path, message: problem.message });
    }
  });

export type BellScheduleInput = z.infer<typeof bellScheduleSchema>;

/**
 * One lesson as the class timetable's dialog sends it (stage 2). The class,
 * day and period come from the cell, and are checked by the action against
 * the class's bell schedule; who may be chosen, against the school.
 */
export const lessonSchema = z.object({
  weekday: z.number().int().min(1).max(6),
  period: z.number().int().min(1).max(PERIODS_MAX),
  subjectId: z.string().trim().min(1, "Choose a subject."),
  /** Blank: no teacher yet. */
  staffMemberId: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((value) => (value ? value : null)),
  /** The lesson's `updatedAt` the editor saw; null when the period was free. */
  version: z.string().nullable(),
});

export type LessonInput = z.infer<typeof lessonSchema>;

/** Each issue's message by its path, "usual.breaks.0.minutes": the first one wins. */
export function problemsByPath(error: z.ZodError<unknown>) {
  const byPath: Record<string, string> = {};

  for (const issue of error.issues) {
    const key = issue.path.join(".");
    byPath[key] ??= issue.message;
  }

  return byPath;
}
