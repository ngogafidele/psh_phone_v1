import { z } from "zod";

/**
 * Validation schemas are kept free of server-only imports so client components
 * can share them. Pulling this from `lib/auth` instead would drag the Prisma
 * client and the `pg` driver into the browser bundle.
 */
/**
 * Signing in: a username, or the email of an account that has no username
 * (every account made before usernames). Lower-cased, as both are stored.
 */
export const credentialsSchema = z.object({
  identifier: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Enter your username or email.")
    .max(160),
  password: z.string().min(1, "Enter your password."),
});

/**
 * A username: chosen once, on a setup link. Lower-case letters, digits, dot
 * and underscore, 3-30 — the same rule as the database CHECK — so no two can
 * differ only by case, and none can look like an email.
 */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Use at least 3 characters.")
  .max(30, "Keep it to 30 characters or fewer.")
  .regex(/^[a-z0-9._]+$/, "Use only letters, numbers, dots and underscores.");

export type Credentials = z.infer<typeof credentialsSchema>;

/**
 * Changing a password.
 *
 * The current password is required even when the account is on a temporary one:
 * a session left open on a shared machine should not be enough to seize the
 * account.
 */
const newPassword = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(200, "That is longer than necessary.");

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword,
    confirmPassword: z.string().min(1, "Repeat the new password."),
  })
  .superRefine((value, ctx) => {
    if (value.newPassword !== value.confirmPassword) {
      ctx.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "The two passwords do not match.",
      });
    }

    if (value.newPassword === value.currentPassword) {
      ctx.addIssue({
        code: "custom",
        path: ["newPassword"],
        message: "Choose a different password from the current one.",
      });
    }
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/**
 * What an account with no email chooses to sign in with on its link: a
 * username, or an email — told apart by the "@", which no username contains.
 */
export const chosenSignInNameSchema = z
  .string()
  .optional()
  .transform((value) => value?.trim().toLowerCase() || undefined)
  .superRefine((value, ctx) => {
    if (value === undefined) {
      return;
    }

    const result = value.includes("@")
      ? z.string().max(160).email("Enter a valid email address.").safeParse(value)
      : usernameSchema.safeParse(value);

    if (!result.success) {
      ctx.addIssue({ code: "custom", message: result.error.issues[0].message });
    }
  });

/**
 * Setting a password from an account link. The link is the proof of identity,
 * so there is no current password; the token is checked by the action.
 */
export const setPasswordSchema = z
  .object({
    token: z.string().min(1),
    /** Asked for only when the account has no email and no username; the action decides. */
    signInName: chosenSignInNameSchema,
    newPassword,
    confirmPassword: z.string().min(1, "Repeat the new password."),
  })
  .superRefine((value, ctx) => {
    if (value.newPassword !== value.confirmPassword) {
      ctx.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "The two passwords do not match.",
      });
    }
  });
