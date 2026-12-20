import { z } from "zod";

/**
 * Shared by the marks dialogs and the Studies marks Server Actions. Every id
 * here is a request, not a permission: the actions look each one up inside
 * the school the server resolved.
 */

const maxScore = z
  .string({ message: "Enter what the test is out of." })
  .trim()
  .min(1, "Enter what the test is out of.")
  // `*`, not `+`: a blank field gets only the message above.
  .regex(/^\d*$/, "Use a whole number, e.g. 20.")
  .transform(Number)
  .pipe(
    z
      .number()
      .min(1, "A test must be out of at least 1.")
      .max(1000, "Keep it to 1000 or less."),
  );

const title = z
  .string()
  .trim()
  .max(40, "Keep the name under 40 characters.")
  .optional()
  .transform((value) => (value ? value.replace(/\s+/g, " ") : undefined));

/** Adding a test. A blank name becomes "CAT n", "Exam" or "Formative n" in the action. */
export const createAssessmentSchema = z.object({
  classId: z.string().trim().min(1),
  subjectId: z.string().trim().min(1),
  termId: z.string().trim().min(1),
  // TVET's three kinds since 2026-12-09; the action keeps a kind to its
  // sheet's scheme.
  kind: z.enum(["CAT", "EXAM", "FORMATIVE", "INTEGRATED", "COMPREHENSIVE"], {
    message: "Choose the kind of test.",
  }),
  title,
  maxScore,
});

export type CreateAssessmentInput = z.infer<typeof createAssessmentSchema>;

/** Renaming a test or changing what it is out of. Its kind never changes. */
export const updateAssessmentSchema = z.object({
  assessmentId: z.string().trim().min(1),
  title: z
    .string()
    .trim()
    .min(1, "Give the test a name.")
    .max(40, "Keep the name under 40 characters.")
    .transform((value) => value.replace(/\s+/g, " ")),
  maxScore,
});

export const deleteAssessmentSchema = z.object({
  assessmentId: z.string().trim().min(1),
});

/**
 * Saving a sheet's grid: the cells that changed. A blank score clears the
 * mark. The test's maximum is not known here; the action checks each score
 * against the test it read from the database.
 */
export const saveMarksSchema = z.object({
  sheetId: z.string().trim().min(1),
  entries: z
    .array(
      z.object({
        assessmentId: z.string().trim().min(1),
        studentId: z.string().trim().min(1),
        score: z.string().max(10),
      }),
    )
    .min(1, "Nothing changed.")
    .max(5000, "Too many marks at once; save in parts."),
});

export type SaveMarksInput = z.infer<typeof saveMarksSchema>;

/**
 * Saving a TVET module's re-assessments for a level (2026-12-09): the cells
 * that changed, each a whole percentage or blank to clear it. The action
 * accepts one only where the learner's annual % is below the pass line.
 */
export const saveReassessmentsSchema = z.object({
  classId: z.string().trim().min(1),
  subjectId: z.string().trim().min(1),
  entries: z
    .array(
      z.object({
        studentId: z.string().trim().min(1),
        percent: z.string().max(10),
      }),
    )
    .min(1, "Nothing changed.")
    .max(1000, "Too many at once; save in parts."),
});

const passLine = (label: string) =>
  z
    .string({ message: `Enter the ${label} pass line.` })
    .trim()
    .min(1, `Enter the ${label} pass line.`)
    .regex(/^\d*$/, "Use a whole number, e.g. 50.")
    .transform(Number)
    .pipe(z.number().min(1, "At least 1%.").max(100, "At most 100%."));

/** A TVET school's pass lines for the current academic year (2026-12-09). */
export const passLinesSchema = z.object({
  complementary: passLine("complementary"),
  general: passLine("general"),
  specific: passLine("specific"),
});
