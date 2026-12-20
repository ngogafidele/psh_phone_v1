import { z } from "zod";

import { NOTE_MAX_LENGTH } from "../report-cards.ts";

/**
 * Shared by the Remarks page and its Server Action (report cards, stage 2,
 * 2026-11-04). Every id is a request, not a permission: the action looks each
 * one up inside the school the server resolved.
 *
 * Only what changed is sent: a field left out of a row is left as it is; an
 * empty string clears it, so the card goes back to a ruled space.
 */

const note = z
  .string()
  .max(NOTE_MAX_LENGTH * 2, "Too long.")
  .optional();

export const saveReportNotesSchema = z.object({
  classId: z.string().trim().min(1),
  /** A term id, or "annual" for the year's notes. */
  period: z.string().trim().min(1),
  rows: z
    .array(
      z.object({
        studentId: z.string().trim().min(1),
        classTeacherRemark: note,
        headTeacherComment: note,
        /** Promoted / Not promoted, or for a TVET level one of the deliberations. */
        decision: z
          .enum([
            "",
            "PROMOTED",
            "NOT_PROMOTED",
            "PROMOTED_FIRST_SITTING",
            "REASSESSMENT_REQUIRED",
            "ADVISED_TO_REPEAT",
            "DISMISSED",
            "PROMOTED_AFTER_REASSESSMENT",
          ])
          .optional(),
      }),
    )
    .min(1, "Nothing changed.")
    .max(500, "Too many students at once."),
});

export type SaveReportNotesInput = z.infer<typeof saveReportNotesSchema>;
