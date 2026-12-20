import { z } from "zod";

/**
 * Shared by the subject dialog and the Studies Server Actions.
 *
 * A subject belongs to one level. The level is not part of this schema: a new
 * subject takes the level of the page it was added on, which the action checks
 * against the school the server resolved, and an edit never moves a subject to
 * another level. Nor is the academic year: a teacher is always recorded for
 * the school's current one.
 */

export const subjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Give the subject a name.")
    .max(80, "Keep the name under 80 characters."),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .max(10, "Keep the code to 10 characters.")
    .regex(/^[A-Z0-9]*$/, "Use letters and digits only, e.g. MATH.")
    .optional()
    .transform((value) => (value ? value : undefined)),
  /**
   * The most marks the subject is out of in one term at this level, CAT and
   * exam together. Required; the database holds it to the same 1-1000.
   */
  maxMarks: z
    .string({ message: "Enter the subject's maximum marks." })
    .trim()
    .min(1, "Enter the subject's maximum marks.")
    // `*`, not `+`: a blank field gets only the message above.
    .regex(/^\d*$/, "Use a whole number, e.g. 100.")
    .transform(Number)
    .pipe(
      z
        .number()
        .min(1, "The maximum must be at least 1.")
        .max(1000, "Keep the maximum to 1000 or less."),
    ),
  /**
   * How many periods a week it should have at this level, for the Timetable's
   * "5 of 6 placed" (2026-12-06). Optional: blank means no target.
   */
  periodsPerWeek: z
    .string()
    .trim()
    .regex(/^\d*$/, "Use a whole number, e.g. 6.")
    .optional()
    .transform((value) => (value ? Number(value) : null))
    .pipe(
      z
        .number()
        .min(1, "At least 1 period a week, or leave it blank.")
        .max(40, "Keep it to 40 periods a week or less.")
        .nullable(),
    ),
  /**
   * The staff member who teaches it at this level this academic year. Blank
   * means none: on an edit, the current teacher is taken off. Who may be
   * chosen is checked by the action, against the school.
   */
  teacherId: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value : undefined)),
});

export type SubjectInput = z.infer<typeof subjectSchema>;

export const updateSubjectSchema = subjectSchema.extend({
  subjectId: z.string().trim().min(1),
});

export type UpdateSubjectInput = z.infer<typeof updateSubjectSchema>;

/**
 * Carries the state wanted, not "flip it": two people switching the same
 * subject off at once must both end with it off.
 */
export const toggleSubjectSchema = z.object({
  subjectId: z.string().trim().min(1),
  active: z.enum(["true", "false"]).transform((value) => value === "true"),
});

/** Deleting a TVET module with no marks (lib/module-delete.ts). */
export const deleteModuleSchema = z.object({
  subjectId: z.string().trim().min(1),
  confirmName: z.string().max(200).optional(),
  confirmedImpact: z.string().max(100).optional(),
});

/**
 * A TVET module (2026-12-09): a subject at Level 3, 4 or 5. Instead of
 * maximum marks it has RTB credits, and its weight (maxMarks) is credits x 10,
 * set by the action. Its kind is required; its trade is optional (none means
 * every trade at the level takes it) and always none for a complementary
 * module, which the action enforces.
 */
export const moduleSchema = subjectSchema.omit({ maxMarks: true }).extend({
  name: z
    .string()
    .trim()
    .min(2, "Give the module a title.")
    .max(80, "Keep the title under 80 characters."),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .max(10, "Keep the code to 10 characters.")
    .regex(/^[A-Z0-9]*$/, "Use letters and digits only, e.g. SWDPR301.")
    .optional()
    .transform((value) => (value ? value : undefined)),
  kind: z.enum(["COMPLEMENTARY", "GENERAL", "SPECIFIC"], {
    message: "Choose the module's kind.",
  }),
  tradeId: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value : null)),
  credits: z
    .string({ message: "Enter the module's credits." })
    .trim()
    .min(1, "Enter the module's credits.")
    .regex(/^\d*$/, "Use a whole number, e.g. 10.")
    .transform(Number)
    .pipe(
      z
        .number()
        .min(1, "A module has at least 1 credit.")
        .max(100, "Keep it to 100 credits or less."),
    ),
});

export type ModuleInput = z.infer<typeof moduleSchema>;

export const updateModuleSchema = moduleSchema.extend({
  subjectId: z.string().trim().min(1),
});

/** A TVET school's trade, added by hand or (Stage 4) from RTB's list. */
export const tradeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Give the trade a name.")
    .max(80, "Keep the name under 80 characters.")
    .transform((value) => value.replace(/\s+/g, " ")),
  sector: z
    .string()
    .trim()
    .min(2, "Give the trade's sector.")
    .max(80, "Keep the sector under 80 characters.")
    .transform((value) => value.replace(/\s+/g, " ")),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .max(12, "Keep the code to 12 characters.")
    .regex(/^[A-Z0-9]*$/, "Use letters and digits only.")
    .optional()
    .transform((value) => (value ? value : null)),
});

export type TradeInput = z.infer<typeof tradeSchema>;

export const updateTradeSchema = tradeSchema.extend({
  tradeId: z.string().trim().min(1),
});

export const toggleTradeSchema = z.object({
  tradeId: z.string().trim().min(1),
  active: z.enum(["true", "false"]).transform((value) => value === "true"),
});

/** Deleting a trade: no confirmation on the first call (lib/trade-delete.ts). */
export const deleteTradeSchema = z.object({
  tradeId: z.string().trim().min(1),
  confirmName: z.string().max(200).optional(),
  confirmedImpact: z.string().max(100).optional(),
});

/**
 * "Add from the RTB list" (TVET Studies stage 4): a trade from RTB's list by
 * name, an RTQF level, and the modules ticked (keys from `rtbChoices`). Each
 * is checked again against the list on the server.
 */
export const rtbLevelSchema = z.object({
  trade: z.string().trim().min(1, "Choose a trade.").max(120),
  level: z.enum(["3", "4", "5"], { message: "Choose an RTQF level." }),
});

export const addFromRtbSchema = rtbLevelSchema.extend({
  keys: z.array(z.string().min(1).max(120)).min(1, "Tick at least one module.").max(100),
});

export type AddFromRtbInput = z.infer<typeof addFromRtbSchema>;
