import { z } from "zod";

// Relative rather than the "@/" alias so this pure-validation module can also
// be imported by the verification script, which runs under plain node.
import { classificationFor } from "../academic-levels.ts";
import { NO_CONTACT_MESSAGE, optionalEmail, optionalMobile } from "./account-contact.ts";
import { ResidencyType, SchoolCategory } from "../generated/prisma/enums.ts";

/**
 * Creating a school, with its first administrator.
 *
 * Note what is absent: the school's `type`, the administrator's password, and
 * anything about the academic calendar. The type is derived from the category
 * and section checkboxes (`classificationFor`), the password is generated
 * server-side, and the calendar is built by the action — none of them are
 * accepted from the client.
 */

/** Turns a school name into a usable slug. Shared so the form can prefill it. */
export function slugify(value: string) {
  return value
    .normalize("NFKD")
    // Strip accents, so "Lycée" becomes "lycee" rather than losing the letter.
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

/**
 * An HTML checkbox submits "on" when ticked and nothing at all when not, so the
 * key is genuinely absent from FormData.
 *
 * `.optional()` is what makes a missing key acceptable — putting `z.undefined()`
 * inside the union does not, and fails with "expected nonoptional", which is to
 * say: unticked boxes are rejected.
 */
const checkbox = z
  .union([z.literal("on"), z.literal("true"), z.literal("false")])
  .optional()
  .transform((value) => value === "on" || value === "true");

/**
 * General Education or TVET, and for General Education the sections it runs.
 * Shared by creating a school and changing its classification later.
 */
const classificationFields = {
  category: z.enum(SchoolCategory, { message: "Choose General Education or TVET." }),
  hasNursery: checkbox,
  hasPrimary: checkbox,
  hasSecondary: checkbox,
};

function requireASection(
  value: { category: SchoolCategory; hasNursery: boolean; hasPrimary: boolean; hasSecondary: boolean },
  ctx: z.RefinementCtx,
) {
  if (!classificationFor(value)) {
    ctx.addIssue({
      code: "custom",
      path: ["hasPrimary"],
      message: "Choose at least one of Nursery, Primary and Secondary.",
    });
  }
}

/** The school's name and location: on creation, and in Settings. */
const schoolName = z
  .string()
  .trim()
  .min(2, "Enter the school's name.")
  .max(120, "Keep the name under 120 characters.");

const schoolLocation = z
  .string()
  .trim()
  .min(2, "Enter the school's location.")
  .max(120, "Keep the location under 120 characters.");

export const createSchoolSchema = z
  .object({
    name: schoolName,
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, "Enter a slug.")
      .max(60, "Keep the slug under 60 characters.")
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Use lowercase letters, numbers and single hyphens.",
      ),
    location: schoolLocation,
    /** Leading segment of this school's student numbers: KHA20260001. */
    studentNumberPrefix: z
      .string()
      .trim()
      .toUpperCase()
      .min(2, "Enter a student ID prefix.")
      .max(6, "Keep the prefix to 6 characters or fewer.")
      .regex(/^[A-Z]+$/, "Use letters only."),
    ...classificationFields,
    residency: z.enum(ResidencyType, { message: "Choose a boarding type." }),

    adminName: z
      .string()
      .trim()
      .min(2, "Enter the administrator's name.")
      .max(120, "Keep the name under 120 characters."),
    // At least one: where the new administrator's setup link is sent. An email
    // that already has an account adds that account instead.
    adminEmail: optionalEmail,
    adminPhone: optionalMobile,
  })
  .superRefine(requireASection)
  .superRefine((value, ctx) => {
    if (!value.adminEmail && !value.adminPhone) {
      ctx.addIssue({ code: "custom", path: ["adminEmail"], message: NO_CONTACT_MESSAGE });
    }
  });

export type CreateSchoolInput = z.infer<typeof createSchoolSchema>;

/** Optional free text: blank is none (null, so saving clears it). */
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((value) => (value ? value.replace(/\s+/g, " ") : null));

/**
 * The school's profile in Settings (2026-11-09): what an administrator or a
 * System Monitor may change. The slug and the student-number prefix are not
 * here: the slug names the school's Cloudinary folder, and numbers have been
 * issued with the prefix.
 *
 * The phone is kept as written, landlines included, and only checked to look
 * like a number. The database CHECKs the same limits.
 */
export const schoolProfileSchema = z.object({
  name: schoolName,
  location: schoolLocation,
  phone: optionalText(30, "Keep the phone number under 30 characters.").refine(
    (value) => value === null || /^\+?[0-9][0-9 ()-]{5,}$/.test(value),
    "Enter a phone number, such as 0788 123 456.",
  ),
  email: optionalEmail.transform((value) => value ?? null),
  postalAddress: optionalText(80, "Keep the P.O. Box under 80 characters."),
});

export type SchoolProfileInput = z.infer<typeof schoolProfileSchema>;

/**
 * A System Monitor changing a school's classification. When that deletes
 * classes or subject credits, the second submission carries the school's name
 * and the counts it was shown (lib/reclassify.ts).
 */
export const schoolClassificationSchema = z
  .object({
    schoolId: z.string().trim().min(1, "Choose a school."),
    ...classificationFields,
    confirmName: z.string().max(200).optional(),
    confirmedImpact: z.string().max(100).optional(),
  })
  .superRefine(requireASection);

/**
 * A System Monitor's feature switches for one school: the features to have off.
 * Which keys may be switched is checked against `lib/features.ts` in the action.
 */
export const schoolFeaturesSchema = z.object({
  schoolId: z.string().trim().min(1, "Choose a school."),
  off: z.array(z.string().trim().min(1)).max(50),
});

export type SchoolFeaturesInput = z.infer<typeof schoolFeaturesSchema>;

/**
 * Adding a System Monitor. The name is needed only for a new account: an
 * existing one keeps its own, so the action asks for it when it is missing.
 */
export const addMonitorSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Enter their email address.")
    .max(160)
    .refine((value) => z.string().email().safeParse(value).success, "Enter a valid email address."),
  name: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((value) => (value ? value.replace(/\s+/g, " ") : undefined)),
});

export type AddMonitorInput = z.infer<typeof addMonitorSchema>;
