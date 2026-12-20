"use server";

import { revalidatePath } from "next/cache";

import { getSystemMonitor } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { AccountLinkPurpose, SchoolRole } from "@/lib/generated/prisma/enums";
import { academicYearBounds, academicYearStartYearFor, termsFor } from "@/lib/academic-year";
import { unusablePasswordHash } from "@/lib/passwords";
import { deliverAccountLink, type LinkDelivery } from "@/lib/account-link-delivery";
import { issueAccountLinkIn, type IssuedAccountLink } from "@/lib/account-links";
import { isSwitchableFeature, SWITCHABLE_FEATURES } from "@/lib/features";
import { featureChanges } from "@/lib/school-features";
import { classificationFor } from "@/lib/academic-levels";
import { confirmsName, impactKey, reclassifySchool, type ReclassifyImpact } from "@/lib/reclassify";
import {
  createSchoolSchema,
  schoolClassificationSchema,
  schoolFeaturesSchema,
} from "@/lib/schemas/school";

/**
 * Creating a school.
 *
 * Everything is one transaction: a school with no administrator, or an
 * administrator with no school, would each be worse than the whole thing
 * failing.
 */

export type CreateSchoolResult =
  | {
      ok: true;
      schoolId: string;
      schoolName: string;
      /** The administrator's email, or their phone when they gave none. */
      adminContact: string;
      /**
       * The new administrator's setup link, to pass on. Null when an existing
       * account was added instead — their password is not touched.
       */
      setupLink: IssuedAccountLink | null;
      /** How the setup link went out; null when no link was issued. */
      delivery: LinkDelivery | null;
      reusedExistingAccount: boolean;
    }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export async function createSchoolAction(
  formData: FormData,
): Promise<CreateSchoolResult> {
  // Server-side, not merely UI-gated: this action is a public endpoint.
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return {
      ok: false,
      error: "Only a System Monitor can create a school.",
    };
  }

  const parsed = createSchoolSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<
        string,
        string[]
      >,
    };
  }

  const data = parsed.data;
  const classification = classificationFor(data);

  if (!classification) {
    return {
      ok: false,
      error: "A General Education school must run at least one section.",
      fieldErrors: { hasPrimary: ["Choose at least one of Nursery, Primary and Secondary."] },
    };
  }

  // Only an email finds an existing account: phones are not unique.
  const existingUser = data.adminEmail
    ? await prisma.user.findUnique({
        where: { email: data.adminEmail },
        select: { id: true, isActive: true, name: true },
      })
    : null;

  // Reactivating a disabled account as a side effect of creating a school would
  // be a surprising thing to do quietly, and leaving it disabled would hand the
  // new school an administrator who cannot sign in.
  if (existingUser && !existingUser.isActive) {
    return {
      ok: false,
      error:
        "That account is deactivated. Reactivate it first, or use a different email address.",
      fieldErrors: { adminEmail: ["This account is deactivated."] },
    };
  }

  // bcrypt is ~100ms of CPU. Hashing inside the transaction would hold a
  // database connection open for the duration of it, for no reason.
  const passwordHash = existingUser ? null : await unusablePasswordHash();

  // The Rwandan school year starts in September, so a school created in
  // January belongs to the year that began the previous autumn.
  const today = new Date();
  const startYear = academicYearStartYearFor(today);
  const academicYear = academicYearBounds(startYear);
  const terms = termsFor(startYear);

  try {
    const school = await prisma.$transaction(async (tx) => {
      const created = await tx.school.create({
        data: {
          name: data.name,
          slug: data.slug,
          ...classification,
          residency: data.residency,
          location: data.location,
          studentNumberPrefix: data.studentNumberPrefix,
          isActive: true,
        },
      });

      const year = await tx.academicYear.create({
        data: {
          schoolId: created.id,
          ...academicYear,
          isCurrent: true,
        },
      });

      for (const term of terms) {
        await tx.term.create({
          data: {
            schoolId: created.id,
            academicYearId: year.id,
            ...term,
            // Terms are contiguous, so exactly one contains today.
            isCurrent: today >= term.startDate && today <= term.endDate,
          },
        });
      }

      let adminId = existingUser?.id;
      let setupLink: IssuedAccountLink | null = null;

      if (!adminId) {
        adminId = (
          await tx.user.create({
            data: {
              name: data.adminName,
              email: data.adminEmail ?? null,
              phone: data.adminPhone ?? null,
              passwordHash: passwordHash!,
              // Cleared when they choose a password through the link.
              mustChangePassword: true,
            },
            select: { id: true },
          })
        ).id;
        setupLink = await issueAccountLinkIn(tx, {
          userId: adminId,
          purpose: AccountLinkPurpose.SETUP,
          issuedById: monitor.id,
        });
      }

      await tx.schoolMembership.create({
        data: {
          userId: adminId,
          schoolId: created.id,
          role: SchoolRole.SCHOOL_ADMIN,
          isActive: true,
        },
      });

      return { ...created, setupLink };
    });

    revalidatePath("/system");

    // After the commit: a link that fails to go out never undoes the school.
    // An SMS is paid from the new school's wallet, which starts empty.
    const delivery = school.setupLink
      ? await deliverAccountLink(school.setupLink, monitor.id, school.id)
      : null;

    return {
      ok: true,
      schoolId: school.id,
      schoolName: school.name,
      adminContact: (data.adminEmail ?? data.adminPhone)!,
      setupLink: school.setupLink,
      delivery,
      reusedExistingAccount: Boolean(existingUser),
    };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const target = error.meta?.target;
      const fields = Array.isArray(target) ? target.map(String) : [String(target)];

      if (fields.some((field) => field.includes("slug"))) {
        return {
          ok: false,
          error: "A school with that slug already exists.",
          fieldErrors: { slug: ["This slug is already taken."] },
        };
      }

      if (fields.some((field) => field.includes("email"))) {
        return {
          ok: false,
          error:
            "That email address was claimed while this form was open. Try again.",
          fieldErrors: { adminEmail: ["This email is already in use."] },
        };
      }

      return { ok: false, error: "That school conflicts with an existing one." };
    }

    throw error;
  }
}

export type SetSchoolFeaturesResult =
  | { ok: true; schoolName: string; changed: number }
  | { ok: false; error: string };

/**
 * Switches features on or off for one school.
 *
 * Off hides the feature from the school's administrators and staff and
 * refuses its pages and actions; nothing is deleted, so switching it back on
 * restores everything. The monitor still sees every feature. Only features
 * whose state changes are written, each with who changed it and when.
 */
export async function setSchoolFeaturesAction(
  formData: FormData,
): Promise<SetSchoolFeaturesResult> {
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return { ok: false, error: "Only a System Monitor can switch features." };
  }

  // `off` repeats, once per feature, so it is read with getAll.
  const parsed = schoolFeaturesSchema.safeParse({
    schoolId: formData.get("schoolId"),
    off: formData.getAll("off"),
  });

  if (!parsed.success) {
    return { ok: false, error: "Those features could not be read. Try again." };
  }

  const { schoolId, off } = parsed.data;

  if (!off.every(isSwitchableFeature)) {
    return { ok: false, error: "One of those features cannot be switched off." };
  }

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: {
      id: true,
      name: true,
      featureSettings: { select: { feature: true, enabled: true } },
    },
  });

  if (!school) {
    return { ok: false, error: "That school no longer exists." };
  }

  const changes = featureChanges(
    SWITCHABLE_FEATURES.map((feature) => feature.key),
    new Map(school.featureSettings.map((setting) => [setting.feature, setting.enabled])),
    off,
  );

  if (changes.length > 0) {
    const changedAt = new Date();

    // One statement per feature, run as a single batch transaction.
    await prisma.$transaction(
      changes.map(({ feature, enabled }) =>
        prisma.schoolFeatureSetting.upsert({
          where: { schoolId_feature: { schoolId: school.id, feature } },
          create: { schoolId: school.id, feature, enabled, changedById: monitor.id, changedAt },
          update: { enabled, changedById: monitor.id, changedAt },
        }),
      ),
    );
  }

  revalidatePath("/system");
  revalidatePath(`/schools/${school.id}`, "layout");

  return { ok: true, schoolName: school.name, changed: changes.length };
}

// ---------------------------------------------------------------------------
// A school's classification
// ---------------------------------------------------------------------------

export type SetSchoolClassificationResult =
  | { ok: true; schoolName: string; deleted: ReclassifyImpact }
  | {
      ok: false;
      error: string;
      fieldErrors?: Record<string, string[]>;
      /** Set when the change would delete something: what, for the person to confirm. */
      confirm?: { schoolName: string; impact: ReclassifyImpact; impactKey: string };
    };

/**
 * Changes whether a school is General Education or TVET, and which sections a
 * General Education school runs.
 *
 * Classes and subjects at levels the new classification does not offer are
 * deleted, with their enrolments and teaching posts
 * (`reclassifySchool`, lib/reclassify.ts). When anything would be, the first
 * call answers with the counts; the change is made by a second call carrying
 * the school's name and those same counts.
 */
export async function setSchoolClassificationAction(
  formData: FormData,
): Promise<SetSchoolClassificationResult> {
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return { ok: false, error: "Only a System Monitor can change a school's classification." };
  }

  const parsed = schoolClassificationSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const classification = classificationFor(parsed.data);

  if (!classification) {
    return {
      ok: false,
      error: "A General Education school must run at least one section.",
      fieldErrors: { hasPrimary: ["Choose at least one of Nursery, Primary and Secondary."] },
    };
  }

  const outcome = await reclassifySchool(prisma, {
    schoolId: parsed.data.schoolId,
    classification,
    confirmName: parsed.data.confirmName,
    confirmedImpact: parsed.data.confirmedImpact,
  });

  if (!outcome.ok) {
    if (outcome.reason === "not-found") {
      return { ok: false, error: "That school no longer exists." };
    }

    const typedSomething = Boolean(parsed.data.confirmName);

    return {
      ok: false,
      error: !typedSomething
        ? "This change deletes data. Check what will go, then confirm."
        : confirmsName(parsed.data.confirmName, outcome.schoolName)
          ? "What this change deletes has changed since you looked. Check it again."
          : "Type the school's name exactly as shown to confirm.",
      confirm: {
        schoolName: outcome.schoolName,
        impact: outcome.impact,
        impactKey: impactKey(outcome.impact),
      },
    };
  }

  revalidatePath("/system");
  revalidatePath(`/schools/${outcome.schoolId}`, "layout");

  return { ok: true, schoolName: outcome.schoolName, deleted: outcome.deleted };
}
