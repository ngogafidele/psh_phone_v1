import { z } from "zod";

// Relative imports, so the verification scripts can load this under plain node.
import { normaliseRwandanPhone } from "../messaging/provider.ts";

/**
 * Where a new account's links are sent: an email, a Rwandan mobile, or both
 * (2026-10-20). At least one is required, by the forms and by the database
 * (CHECK User_contact_check). The email is also the sign-in name; an account
 * with only a mobile gets its sign-in name, a username or an email, from its
 * holder on the setup link (2026-10-22).
 */

/** Blank means none. Lower-cased, as emails are stored. */
export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(160)
  .optional()
  .transform((value) => (value ? value : undefined))
  .refine(
    (value) => value === undefined || z.string().email().safeParse(value).success,
    "Enter a valid email address.",
  );

/** Blank means none; otherwise a Rwandan mobile, stored as +2507XXXXXXXX. */
export const optionalMobile = z
  .string()
  .trim()
  .max(30)
  .optional()
  .transform((value) => (value ? value : undefined))
  .refine(
    (value) => value === undefined || normaliseRwandanPhone(value) !== null,
    "Enter a Rwandan mobile number, such as 0788 123 456.",
  )
  .transform((value) => (value === undefined ? undefined : normaliseRwandanPhone(value)!));

export const NO_CONTACT_MESSAGE =
  "Give an email or a Rwandan mobile number, so the account link can be sent.";
