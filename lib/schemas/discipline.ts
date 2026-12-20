import { z } from "zod";

// Relative rather than the "@/" alias so this pure-validation module can also
// be imported by the verification script, which runs under plain node without
// the bundler's path mapping.
import { OTHER_REASON_OPTION, RED_LINE_MAX, RED_LINE_MIN } from "../discipline.ts";
import { ViolationCategory } from "../generated/prisma/enums.ts";

/**
 * Shared by the client forms and the Server Actions.
 *
 * Note what is absent from `recordViolationSchema`: `termId` and
 * `recordedById`, which the server works out for itself. `pointsDeducted` is
 * submitted, because the recorder may lower a violation's deduction, but this
 * schema only bounds it: the action refuses anything above the violation's
 * configured deduction, read from the database.
 */

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.");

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

export const violationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Give the violation a name.")
    .max(80, "Keep the name under 80 characters."),
  category: z.enum(ViolationCategory, { message: "Choose a category." }),
  defaultDeduction: z.coerce
    .number()
    .int("Points must be a whole number.")
    .min(1, "A violation must deduct at least one point.")
    .max(40, "A single violation cannot cost more than the full 40 points."),
  description: optionalText(300),
  // The school's decision the violation comes with (2026-11-28); "" for none.
  // The action checks it is this school's (a composite FK holds it too).
  decisionTypeId: z
    .string()
    .trim()
    .optional()
    .transform((value) => value || null),
  // An unticked checkbox submits no key at all, so this must be `.optional()`:
  // `z.undefined()` inside the union rejects the missing key instead.
  isActive: z
    .union([z.literal("on"), z.literal("true"), z.literal("false")])
    .optional()
    .transform((value) => value === "on" || value === "true"),
});

export type ViolationInput = z.infer<typeof violationSchema>;

/**
 * The red line form (2026-11-28): a tick to use one, and the score. Unticked
 * clears it, whatever the box holds, so the result is the line or null.
 */
export const redLineSchema = z
  .object({
    enabled: z
      .union([z.literal("on"), z.literal("true"), z.literal("false")])
      .optional()
      .transform((value) => value === "on" || value === "true"),
    redLine: z.string().trim().optional(),
  })
  .superRefine((value, context) => {
    if (!value.enabled) {
      return;
    }

    const line = Number(value.redLine);

    if (!value.redLine || !Number.isInteger(line) || line < RED_LINE_MIN || line > RED_LINE_MAX) {
      context.addIssue({
        code: "custom",
        path: ["redLine"],
        message: `Enter a whole number from ${RED_LINE_MIN} to ${RED_LINE_MAX}.`,
      });
    }
  })
  .transform((value) => ({
    redLine: value.enabled ? Number(value.redLine) : null,
  }));

export const updateViolationSchema = violationSchema.extend({
  violationId: z.string().trim().min(1),
});

export type UpdateViolationInput = z.infer<typeof updateViolationSchema>;

export const toggleViolationSchema = z.object({
  violationId: z.string().trim().min(1),
});

export const recordViolationSchema = z.object({
  studentId: z.string().trim().min(1, "Choose a student."),
  violationId: z.string().trim().min(1, "Choose a violation."),
  occurredAt: dateString,
  /**
   * The deduction to apply: the violation's configured one or less, down to 0.
   * A blank field is missing, not 0 — `z.coerce` alone would read "" as 0.
   */
  pointsDeducted: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.coerce
      .number({ message: "Enter the points to deduct." })
      .int("Points must be a whole number.")
      .min(0, "Points cannot be below 0.")
      .max(40, "A single violation cannot cost more than the full 40 points."),
  ),
  notes: optionalText(500),
  /**
   * Whether to text the guardian. An unticked checkbox submits nothing, so a
   * missing key means no — sending is always an explicit choice.
   */
  notifyGuardian: z
    .union([z.literal("on"), z.literal("true"), z.literal("false")])
    .optional()
    .transform((value) => value === "on" || value === "true"),
});

export type RecordViolationInput = z.infer<typeof recordViolationSchema>;

/** A class of this size is far beyond any real one; it only bounds the write. */
export const CLASS_DEDUCTION_MAX_STUDENTS = 500;

/**
 * One violation for a whole class (2026-11-12): the same fields and rules as
 * recording one, for the students ticked. The class comes
 * from the page, never the form, and the server checks every student against
 * that class's roster. `confirmDuplicate` carries the key of a warning already
 * shown (`classDeductionKey`), so only that violation and date are confirmed.
 */
const classRecordFields = recordViolationSchema.omit({ studentId: true, notifyGuardian: true });

/**
 * Points taken for a reason that is not one of the school's violations
 * (`OTHER_REASON_OPTION` as the violation): the reason is the record, so it
 * must be written, and taking 0 points for it would record nothing.
 */
function writtenReasonRules(
  value: { violationId: string; notes?: string; pointsDeducted: number },
  context: z.RefinementCtx,
) {
  if (value.violationId !== OTHER_REASON_OPTION) {
    return;
  }

  if (!value.notes) {
    context.addIssue({
      code: "custom",
      path: ["notes"],
      message: "Write the reason, such as Deliberation.",
    });
  }

  if (value.pointsDeducted < 1) {
    context.addIssue({
      code: "custom",
      path: ["pointsDeducted"],
      message: "Enter at least 1 point.",
    });
  }
}

export const classViolationSchema = classRecordFields
  .extend({
    studentIds: z
      .array(z.string().trim().min(1))
      .min(1, "Tick at least one student.")
      .max(CLASS_DEDUCTION_MAX_STUDENTS, "That is too many students for one class."),
    confirmDuplicate: z.string().trim().max(200).optional(),
    /**
     * Whether to text Parent 1 of each student ticked (2026-11-12). Missing
     * means no, as when recording for one student.
     */
    notifyGuardians: z
      .union([z.literal("on"), z.literal("true"), z.literal("false")])
      .optional()
      .transform((value) => value === "on" || value === "true"),
    /**
     * How many SMS the sender agreed to, as the server counted them the first
     * time. Nothing is sent until this matches the count made again.
     */
    confirmSms: z.string().trim().max(10).optional(),
  })
  .superRefine(writtenReasonRules);

/**
 * Editing what was recorded for a whole class (2026-11-12): the same fields
 * and rules, applied to every student's record from it that still stands.
 * Which one comes from the page, and the students never change.
 */
export const editClassDeductionSchema = classRecordFields.superRefine(writtenReasonRules);

export type EditClassDeductionInput = z.infer<typeof editClassDeductionSchema>;

export type ClassViolationInput = z.infer<typeof classViolationSchema>;

/**
 * Editing a record (2026-10-27): the same fields and rules as recording one.
 * The student never changes. `notifyGuardian` here means a corrected text,
 * offered only when Parent 1 was texted about the record before.
 */
export const editRecordSchema = recordViolationSchema
  .omit({ studentId: true })
  .extend({ recordId: z.string().trim().min(1) });

export type EditRecordInput = z.infer<typeof editRecordSchema>;

// ---------------------------------------------------------------------------
// Decisions below the red line (2026-11-28)
// ---------------------------------------------------------------------------

/** A ticked checkbox posts "on"; an unticked one posts nothing at all. */
const tick = z
  .union([z.literal("on"), z.literal("true"), z.literal("false")])
  .optional()
  .transform((value) => value === "on" || value === "true");

/** One of the school's own decisions, as on its form. */
export const decisionTypeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Give the decision a name.")
    .max(80, "Keep the name under 80 characters."),
  description: optionalText(300),
  expelsStudent: tick,
  needsDates: tick,
  isActive: tick,
});

export type DecisionTypeInput = z.infer<typeof decisionTypeSchema>;

export const updateDecisionTypeSchema = decisionTypeSchema.extend({
  decisionTypeId: z.string().trim().min(1),
});

/** Switching a decision off or back on sends the state wanted, not a flip. */
export const toggleDecisionTypeSchema = z.object({
  decisionTypeId: z.string().trim().min(1),
  isActive: z.enum(["true", "false"]).transform((value) => value === "true"),
});

/**
 * Taking a decision for a student. The term, the points and the red line are
 * the server's, never the form's. Dates are read only when the decision asks
 * for them; the action checks that, since only it knows the decision.
 */
export const recordDecisionSchema = z
  .object({
    studentId: z.string().trim().min(1),
    decisionTypeId: z.string().trim().min(1, "Choose a decision."),
    // The violation it answers, when taken for one that came with a decision.
    recordId: z
      .string()
      .trim()
      .optional()
      .transform((value) => value || undefined),
    startsOn: z.union([z.literal(""), dateString]).optional(),
    endsOn: z.union([z.literal(""), dateString]).optional(),
    notes: optionalText(500),
  })
  .superRefine((value, context) => {
    if (value.startsOn && value.endsOn && value.endsOn < value.startsOn) {
      context.addIssue({
        code: "custom",
        path: ["endsOn"],
        message: "The end cannot be before the start.",
      });
    }
  })
  .transform((value) => ({
    ...value,
    startsOn: value.startsOn || undefined,
    endsOn: value.endsOn || undefined,
  }));

export type RecordDecisionInput = z.infer<typeof recordDecisionSchema>;
