"use server";

import { revalidatePath } from "next/cache";

import { canUseFeature, getFeatureAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { StudentStatus } from "@/lib/generated/prisma/enums";
import { readEditedNotice } from "@/lib/messaging/edited-notice";
import { permissionNoticeSender, sendPermissionNotice } from "@/lib/messaging/permission-notice";
import { canResendSms, RESEND_PAUSED } from "@/lib/messaging/resend-policy";
import { canTextParentLater, fromKigaliDateTime } from "@/lib/permissions";
import {
  grantPermissionSchema,
  markReturnedSchema,
  textParentSchema,
} from "@/lib/schemas/permissions";

/**
 * Mutations for the Permissions feature.
 *
 * Granting and confirming a return are day-to-day work, so any member of the
 * school may do both — the same footing as recording a violation. What keeps
 * them accountable is that each is stamped with the signed-in user, taken from
 * the session and never from the form.
 *
 * The same goes for texting the guardian, when granting or later: any member
 * may choose to, like a discipline notice, and the message records who asked
 * for it.
 */

/** What happened to the guardian notice, when one was asked for. */
export type GuardianNoticeOutcome =
  | { ok: true; to: string }
  | { ok: false; error: string };

export type GrantPermissionResult =
  | {
      ok: true;
      permissionId: string;
      studentName: string;
      notice: GuardianNoticeOutcome | null;
    }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export type ActionResult = { ok: true } | { ok: false; error: string };

const GENERIC_DENIAL = "You do not have access to this school.";

export async function grantPermissionAction(
  schoolId: string,
  formData: FormData,
): Promise<GrantPermissionResult> {
  const access = await getFeatureAccess(schoolId, "permissions");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  const parsed = grantPermissionSchema.safeParse(Object.fromEntries(formData));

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

  const { school, user } = access;
  const { studentId, destination, reason, notifyGuardian } = parsed.data;

  // An administrator's own wording, checked before anything is saved.
  const edited = notifyGuardian
    ? await readEditedNotice(access, "permissions", formData.get("smsBody"))
    : ({ ok: true, body: undefined } as const);

  if (!edited.ok) {
    return { ok: false, error: edited.error, fieldErrors: { smsBody: [edited.error] } };
  }

  // Scoped to the resolved school: another school's student is not found.
  const student = await prisma.student.findFirst({
    where: { id: studentId, schoolId: school.id, deletedAt: null },
    select: {
      id: true,
      name: true,
      status: true,
    },
  });

  if (!student) {
    return {
      ok: false,
      error: "That student does not belong to this school.",
      fieldErrors: { studentId: ["Choose a student from this school."] },
    };
  }

  // A transferred or graduated student is not the school's to send out.
  if (student.status !== StudentStatus.ACTIVE) {
    return {
      ok: false,
      error: "Only an active student can be given permission to leave.",
      fieldErrors: { studentId: ["Choose an active student."] },
    };
  }

  const permission = await prisma.studentPermission.create({
    data: {
      schoolId: school.id,
      studentId: student.id,
      destination,
      reason,
      // Both already proven parseable by the schema.
      departsAt: fromKigaliDateTime(parsed.data.departsAt)!,
      returnsBy: fromKigaliDateTime(parsed.data.returnsBy)!,
      // From the session, never the form.
      grantedById: user.id,
    },
  });

  const studentName = student.name;

  // Opt-in, chosen by whoever grants it. Sent only after the permission is
  // saved, and its failure (no SMS left, no number, provider down) never
  // undoes the permission: the student is still allowed out, and the person
  // granting it is told the guardian was not reached.
  let notice: GuardianNoticeOutcome | null = null;

  if (notifyGuardian && !(await canUseFeature(access, "messaging"))) {
    // The checkbox is not offered then; this is a form left open while a
    // System Monitor switched Messaging off.
    notice = { ok: false, error: "Texting parents is switched off for this school." };
  } else if (notifyGuardian) {
    const outcome = await sendPermissionNotice({
      school,
      permissionId: permission.id,
      requestedById: user.id,
      body: edited.body,
    });

    notice = outcome.ok
      ? { ok: true, to: outcome.to }
      : { ok: false, error: outcome.error };
  }

  revalidatePath(`/schools/${school.id}/permissions`);

  return { ok: true, permissionId: permission.id, studentName, notice };
}

/**
 * Texts Parent 1 about a permission that was granted without reaching them:
 * never texted, or the last text failed (`canTextParentLater`). Once a text
 * is pending, sent or delivered, this refuses rather than texting twice.
 */
export async function textParentAction(
  schoolId: string,
  formData: FormData,
): Promise<GuardianNoticeOutcome> {
  const access = await getFeatureAccess(schoolId, "permissions");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (!(await canUseFeature(access, "messaging"))) {
    return { ok: false, error: "Texting parents is switched off for this school." };
  }

  const parsed = textParentSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return { ok: false, error: "That permission could not be identified." };
  }

  const { school, user } = access;

  // Scoped to the resolved school: another school's permission is not found.
  const permission = await prisma.studentPermission.findFirst({
    where: { id: parsed.data.permissionId, schoolId: school.id, student: { deletedAt: null } },
    select: {
      id: true,
      smsMessages: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { status: true },
      },
    },
  });

  if (!permission) {
    return { ok: false, error: "That permission was not found." };
  }

  if (!canTextParentLater(permission.smsMessages[0]?.status ?? null)) {
    return { ok: false, error: "Parent 1 has already been texted about this permission." };
  }

  // Again after a failure is a resend, paused while Pindo sends; a first text is not.
  if (permission.smsMessages.length > 0 && !(await canResendSms(access.isMonitor))) {
    return { ok: false, error: RESEND_PAUSED };
  }

  // A resend is recorded under, and carries the number of, the original sender.
  const sender = await permissionNoticeSender(school.id, permission.id, user.id);
  const edited = await readEditedNotice(access, "permissions", formData.get("smsBody"), sender);

  if (!edited.ok) {
    return edited;
  }

  const outcome = await sendPermissionNotice({
    school,
    permissionId: permission.id,
    requestedById: sender,
    body: edited.body,
  });

  revalidatePath(`/schools/${school.id}/permissions`);

  return outcome.ok
    ? { ok: true, to: outcome.to }
    : { ok: false, error: outcome.error };
}

/**
 * Confirms a student is back. The time is the server's clock at the moment of
 * confirming, not a value from the form, and who confirmed it is recorded
 * beside it.
 *
 * Conditional on the permission still being open, so two people confirming
 * the same return at once cannot overwrite each other's record.
 */
export async function markReturnedAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "permissions");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  const parsed = markReturnedSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return { ok: false, error: "That permission could not be identified." };
  }

  const { school, user } = access;
  const now = new Date();

  const { count } = await prisma.studentPermission.updateMany({
    where: {
      id: parsed.data.permissionId,
      schoolId: school.id,
      student: { deletedAt: null },
      returnedAt: null,
      departsAt: { lte: now },
    },
    data: { returnedAt: now, returnRecordedById: user.id },
  });

  if (count === 0) {
    // Say why, without revealing anything outside this school.
    const permission = await prisma.studentPermission.findFirst({
      where: { id: parsed.data.permissionId, schoolId: school.id, student: { deletedAt: null } },
      select: { returnedAt: true },
    });

    return {
      ok: false,
      error: !permission
        ? "That permission was not found."
        : permission.returnedAt
          ? "That return has already been confirmed."
          : "The student has not left yet, so they cannot be marked as returned.",
    };
  }

  revalidatePath(`/schools/${school.id}/permissions`);

  return { ok: true };
}
