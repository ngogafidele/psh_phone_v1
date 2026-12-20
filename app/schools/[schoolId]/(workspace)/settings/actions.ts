"use server";

import { revalidatePath } from "next/cache";

import { createNextAcademicYear, setCurrentTerm, setTermDates } from "@/lib/academic-calendar";
import { getSchoolAccess, type SchoolAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { SchoolRole } from "@/lib/generated/prisma/enums";
import { termDatesSchema } from "@/lib/schemas/calendar";
import { schoolProfileSchema } from "@/lib/schemas/school";

/**
 * Settings (2026-11-09): the school's profile and its academic calendar.
 *
 * School administrators and System Monitors only. Each action resolves access
 * itself and works on the school the server returned, never an id from the
 * form; anyone else is told only that they have no access.
 */

export type SettingsResult =
  | { ok: true; message: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const DENIED = "Only a school administrator can change the school's settings.";
const NO_ACCESS = "You do not have access to this school.";

/** The school, when the caller administers it or is a System Monitor. */
async function settingsAccess(schoolId: string): Promise<SchoolAccess | { error: string }> {
  const access = await getSchoolAccess(schoolId);
  if (!access) return { error: NO_ACCESS };
  if (access.role === SchoolRole.STAFF) return { error: DENIED };
  return access;
}

/**
 * The school's name, location and contact details. The slug and the
 * student-number prefix are left as they are (see `schoolProfileSchema`).
 * A save that changes nothing is refused, so `updatedById` always names
 * someone who really changed something.
 */
export async function updateSchoolProfileAction(
  schoolId: string,
  formData: FormData,
): Promise<SettingsResult> {
  const access = await settingsAccess(schoolId);
  if ("error" in access) return { ok: false, error: access.error };

  const parsed = schoolProfileSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const { school } = access;
  const next = parsed.data;
  const unchanged =
    next.name === school.name &&
    next.location === school.location &&
    next.phone === school.phone &&
    next.email === school.email &&
    next.postalAddress === school.postalAddress;

  if (unchanged) {
    return { ok: false, error: "Nothing has changed." };
  }

  await prisma.school.update({
    where: { id: school.id },
    data: { ...next, updatedById: access.user.id },
  });

  // The name is in every page's header and sidebar.
  revalidatePath(`/schools/${school.id}`, "layout");

  return { ok: true, message: "School details saved." };
}

/** Makes a term (and its year) the school's current one: `setCurrentTerm`. */
export async function makeTermCurrentAction(schoolId: string, termId: string): Promise<SettingsResult> {
  const access = await settingsAccess(schoolId);
  if ("error" in access) return { ok: false, error: access.error };

  if (typeof termId !== "string" || termId === "") {
    return { ok: false, error: "Choose a term." };
  }

  const result = await setCurrentTerm(prisma, access.school.id, termId);
  if (!result.ok) return result;

  revalidatePath(`/schools/${access.school.id}`, "layout");

  return {
    ok: true,
    message:
      result.move === "later-year"
        ? `The school is now on ${result.yearName}, ${result.termName}.`
        : `${result.termName} is now the current term.`,
  };
}

/** Creates the academic year after the newest, not current: `createNextAcademicYear`. */
export async function createNextAcademicYearAction(schoolId: string): Promise<SettingsResult> {
  const access = await settingsAccess(schoolId);
  if ("error" in access) return { ok: false, error: access.error };

  const result = await createNextAcademicYear(prisma, access.school.id, access.user.id);
  if (!result.ok) return result;

  revalidatePath(`/schools/${access.school.id}`, "layout");

  return { ok: true, message: `${result.yearName} created, with its three terms.` };
}

/**
 * A term's start and end: `setTermDates`, which checks them against the year,
 * the other terms and what is already recorded in the term.
 */
export async function updateTermDatesAction(
  schoolId: string,
  termId: string,
  formData: FormData,
): Promise<SettingsResult> {
  const access = await settingsAccess(schoolId);
  if ("error" in access) return { ok: false, error: access.error };

  if (typeof termId !== "string" || termId === "") {
    return { ok: false, error: "Choose a term." };
  }

  const parsed = termDatesSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const result = await setTermDates(prisma, access.school.id, termId, parsed.data, access.user.id);
  if (!result.ok) return result;

  revalidatePath(`/schools/${access.school.id}`, "layout");

  return { ok: true, message: `${result.termName} of ${result.yearName} now has its new dates.` };
}
