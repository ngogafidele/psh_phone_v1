import { z } from "zod";

// Relative rather than the "@/" alias so this pure-validation module can also
// be imported by the tests and the verification script, which run under plain
// node without the bundler's path mapping.
import { fromKigaliDateTime } from "../permissions.ts";

/**
 * Shared by the grant form and the Server Actions.
 *
 * Note what is absent: `grantedById`, `returnedAt` and `returnRecordedById`.
 * Who gave the permission is the signed-in user, and a return is stamped by
 * the server's clock when someone confirms it — none of them comes from a form.
 */

const dateTime = (message: string) =>
  z
    .string()
    .trim()
    .refine((value) => fromKigaliDateTime(value) !== null, message);

export const grantPermissionSchema = z
  .object({
    studentId: z.string().trim().min(1, "Choose a student."),
    destination: z
      .string()
      .trim()
      .min(2, "Say where the student is going.")
      .max(120, "Keep the destination under 120 characters."),
    reason: z
      .string()
      .trim()
      .min(2, "Say why the student is going.")
      .max(300, "Keep the reason under 300 characters."),
    departsAt: dateTime("Enter when the student leaves."),
    returnsBy: dateTime("Enter when the student is due back."),
    /**
     * Whether to text the guardian. An unticked checkbox submits nothing, so
     * a missing key means no — sending is always an explicit choice.
     */
    notifyGuardian: z
      .union([z.literal("on"), z.literal("true"), z.literal("false")])
      .optional()
      .transform((value) => value === "on" || value === "true"),
  })
  .superRefine((value, ctx) => {
    const departs = fromKigaliDateTime(value.departsAt);
    const returns = fromKigaliDateTime(value.returnsBy);

    // Mirrors the StudentPermission_window_check constraint.
    if (departs && returns && returns <= departs) {
      ctx.addIssue({
        code: "custom",
        path: ["returnsBy"],
        message: "The return must be after the departure.",
      });
    }
  });

export type GrantPermissionInput = z.infer<typeof grantPermissionSchema>;

export const markReturnedSchema = z.object({
  permissionId: z.string().trim().min(1),
});

export const textParentSchema = markReturnedSchema;
