import { z } from "zod";

// Relative rather than the "@/" alias so this pure-validation module can also
// be imported by the unit tests, which run under plain node.
import { Gender, StudentStatus } from "../generated/prisma/enums.ts";

/**
 * Shared by the client forms and the Server Actions. No server-only imports, so
 * the same rules run in the browser for feedback and on the server as the
 * actual control — the client copy is a convenience, never the gate.
 */

/**
 * Date inputs hand back "YYYY-MM-DD". Keeping it a string through validation
 * and converting at the boundary avoids the timezone drift you get from letting
 * the runtime parse a bare date in local time.
 */
const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.");

/** Parses a validated "YYYY-MM-DD" to UTC midnight, matching how dates are stored. */
export function toUtcDate(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === "" ? undefined : value));

const optionalEmail = z
  .string()
  .trim()
  .max(120)
  .optional()
  .transform((value) => (value === "" ? undefined : value))
  .refine(
    (value) => value === undefined || z.string().email().safeParse(value).success,
    "Enter a valid email address.",
  );

/**
 * A person's whole name in one field, surname first by convention. Runs of
 * spaces collapse to one, so the stored name sorts and matches cleanly.
 */
export const personName = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(150, "Keep the name under 150 characters.")
  .transform((value) => value.replace(/\s+/g, " "));

export const createClassSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Give the class a name.")
    .max(60, "Keep the name under 60 characters."),
  level: z.string().trim().min(2, "Choose a level."),
  academicYearId: z.string().trim().min(1, "Choose an academic year."),
  capacity: z.coerce
    .number()
    .int("Capacity must be a whole number.")
    .min(1, "Capacity must be at least 1.")
    .max(300, "Capacity looks too high."),
  /**
   * A TVET level's trade (2026-12-09). Blank means none; the action checks it
   * is this school's and ignores it outside a TVET school.
   */
  tradeId: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value : null)),
});

export type CreateClassInput = z.infer<typeof createClassSchema>;

export const updateClassSchema = createClassSchema.extend({
  classId: z.string().min(1),
});

export type UpdateClassInput = z.infer<typeof updateClassSchema>;

/** Deleting a class: no confirmation on the first call (lib/class-delete.ts). */
export const deleteClassSchema = z.object({
  classId: z.string().trim().min(1),
  confirmName: z.string().max(200).optional(),
  confirmedImpact: z.string().max(100).optional(),
});

/** A date field that may be left blank: "" and absent both become undefined. */
const optionalDate = z
  .union([z.literal(""), dateString])
  .optional()
  .transform((value) => value || undefined);

/**
 * No `studentNumber`: it is generated on the server from the school's prefix,
 * the academic year and the next free sequence. Accepting one from the form
 * would put the uniqueness rule back in the hands of whoever is typing.
 *
 * Only the name is required (2026-12-10, the user's choice; Parent 1's name
 * was required too until then). Everything else may be blank, as in the
 * Excel import (decision, 2026-10-26: what an import may leave out, the form
 * may too). A blank admission date is filled in by the
 * action: today when registering, the stored date when editing.
 */
export const createStudentSchema = z.object({
  name: personName,
  gender: z
    .union([z.literal(""), z.enum(Gender)], { message: "Choose a gender." })
    .optional()
    .transform((value) => value || undefined),
  dateOfBirth: optionalDate,
  admissionDate: optionalDate,
  // Expelled is set only by a discipline decision, and taken back only by
  // deleting it (2026-11-28): never chosen here.
  status: z
    .enum(StudentStatus)
    .refine((value) => value !== StudentStatus.EXPELLED, {
      message: "Expelled is set by a discipline decision.",
    })
    .default(StudentStatus.ACTIVE),
  phone: optionalText(30),
  email: optionalEmail,
  // Parent 1 is the contact the school texts and calls. Their name and phone
  // may be blank, the phone also not a Rwandan mobile: kept as written, and
  // flagged on the student's row, since SMS cannot reach it. Parent 2 is
  // kept, and optional.
  parent1Name: optionalText(120),
  parent1Phone: optionalText(30),
  parent2Name: optionalText(120),
  parent2Phone: optionalText(30),
  // Where the student lives, by Rwanda's administrative levels. Free text.
  district: optionalText(80),
  sector: optionalText(80),
  cell: optionalText(80),
  village: optionalText(80),
});

export type CreateStudentInput = z.infer<typeof createStudentSchema>;

/**
 * One row of a System Monitor's Excel import: the same rules as the form
 * (decisions, 2026-10-14 and 2026-10-15: a missing or mistyped number must not
 * stop a school's import; 2026-10-26: the form follows the import). The
 * importer fills a blank admission date with the day of the import.
 */
export const importStudentSchema = createStudentSchema;

export type ImportStudentInput = z.infer<typeof importStudentSchema>;

/**
 * Editing a registered student. The same fields and rules as registration,
 * plus which student — and still no `studentNumber`: the ID is issued once and
 * printed on rosters, so it is not something a form gets to change.
 */
export const updateStudentSchema = createStudentSchema.extend({
  studentId: z.string().trim().min(1),
});

export type UpdateStudentInput = z.infer<typeof updateStudentSchema>;

/**
 * The header student lookup.
 *
 * Two characters is the floor so a single keystroke cannot fan out into a scan
 * of every student in the school; the ceiling keeps a pasted paragraph from
 * becoming a query.
 */
export const searchStudentsSchema = z.object({
  query: z.string().trim().min(2).max(80),
});

export type SearchStudentsInput = z.infer<typeof searchStudentsSchema>;

/** Moving a student who already exists in this school into this class. */
export const enrollExistingStudentSchema = z.object({
  studentId: z.string().trim().min(1, "Choose a student."),
});

/** Ending a student's enrolment in one class. */
export const dropStudentSchema = z.object({
  studentId: z.string().trim().min(1, "Choose a student."),
});

export type DropStudentInput = z.infer<typeof dropStudentSchema>;

export type EnrollExistingStudentInput = z.infer<
  typeof enrollExistingStudentSchema
>;
