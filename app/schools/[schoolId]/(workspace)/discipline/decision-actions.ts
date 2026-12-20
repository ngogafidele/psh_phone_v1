"use server";

import { revalidatePath } from "next/cache";

import { canUseFeature, getFeatureAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { deleteDecision, takeDecision, undoExpulsion } from "@/lib/discipline-decisions";
import { STUDENT_STATUS_LABELS } from "@/lib/format";
import {
  decisionNoticeSender,
  findNoticeDecision,
  sendDecisionNotice,
} from "@/lib/messaging/decision-notice";
import { readEditedNotice } from "@/lib/messaging/edited-notice";
import { canResendSms, RESEND_PAUSED } from "@/lib/messaging/resend-policy";
import { canTextParentLater } from "@/lib/permissions";
import { isUniqueViolation } from "@/lib/prisma-errors";
import { getAcademicContext } from "@/lib/queries/academic";
import { canManageDiscipline } from "@/lib/queries/staff";
import { wordingFor } from "@/lib/wording";
import {
  decisionTypeSchema,
  recordDecisionSchema,
  toggleDecisionTypeSchema,
  updateDecisionTypeSchema,
} from "@/lib/schemas/discipline";

/**
 * Decisions below the red line (2026-11-28): the school's own list of
 * decisions, and taking or deleting one for a student. Administrators,
 * System Monitors and Discipline managers (2026-12-16) only; staff see them.
 */

/** What happened to the text to Parent 1, when one was asked for. */
export type DecisionNoticeOutcome = { ok: true; to: string } | { ok: false; error: string };

export type DecisionActionResult =
  | { ok: true; expelled?: boolean; notice?: DecisionNoticeOutcome | null }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const GENERIC_DENIAL = "You do not have access to this school.";
const ADMIN_ONLY = "Only a school administrator or a Discipline manager can do this.";

/**
 * The caller's access when they may manage decisions in the school, or the
 * message to give: staff are told why, anyone else learns nothing.
 */
async function deciderAccess(schoolId: string, staffMessage = ADMIN_ONLY) {
  const access = await getFeatureAccess(schoolId, "discipline");

  if (!access) {
    return { access: null, error: GENERIC_DENIAL } as const;
  }

  return !(await canManageDiscipline(access))
    ? ({ access: null, error: staffMessage } as const)
    : ({ access, error: null } as const);
}

function refresh(schoolId: string) {
  // A decision changes rosters, the dashboard, and an expulsion the student's
  // status everywhere: the whole school's subtree.
  revalidatePath(`/schools/${schoolId}`, "layout");
}

const nameTaken = (): DecisionActionResult => ({
  ok: false,
  error: "This school already has a decision with that name.",
  fieldErrors: { name: ["That name is already in use."] },
});

export async function createDecisionTypeAction(
  schoolId: string,
  formData: FormData,
): Promise<DecisionActionResult> {
  const { access, error } = await deciderAccess(schoolId);

  if (!access) {
    return { ok: false, error };
  }

  const parsed = decisionTypeSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  try {
    await prisma.disciplineDecisionType.create({
      data: { schoolId: access.school.id, ...parsed.data },
    });
  } catch (error) {
    if (isUniqueViolation(error, "DisciplineDecisionType_schoolId_name_key")) {
      return nameTaken();
    }

    throw error;
  }

  refresh(access.school.id);
  return { ok: true };
}

/**
 * Editing a decision changes what taking it does from now on. Decisions
 * already taken keep what they did: whether they expelled is on each one.
 */
export async function updateDecisionTypeAction(
  schoolId: string,
  formData: FormData,
): Promise<DecisionActionResult> {
  const { access, error } = await deciderAccess(schoolId);

  if (!access) {
    return { ok: false, error };
  }

  const parsed = updateDecisionTypeSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const { decisionTypeId, ...data } = parsed.data;

  try {
    // Scoped in the write itself: another school's decision matches nothing.
    const { count } = await prisma.disciplineDecisionType.updateMany({
      where: { id: decisionTypeId, schoolId: access.school.id },
      data,
    });

    if (count === 0) {
      return { ok: false, error: "That decision does not belong to this school." };
    }
  } catch (error) {
    if (isUniqueViolation(error, "DisciplineDecisionType_schoolId_name_key")) {
      return nameTaken();
    }

    throw error;
  }

  refresh(access.school.id);
  return { ok: true };
}

/** Retires or restores a decision; there is no delete, as decisions hold it. */
export async function toggleDecisionTypeAction(
  schoolId: string,
  formData: FormData,
): Promise<DecisionActionResult> {
  const { access, error } = await deciderAccess(schoolId);

  if (!access) {
    return { ok: false, error };
  }

  const parsed = toggleDecisionTypeSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return { ok: false, error: "That decision could not be identified." };
  }

  const { count } = await prisma.disciplineDecisionType.updateMany({
    where: { id: parsed.data.decisionTypeId, schoolId: access.school.id },
    data: { isActive: parsed.data.isActive },
  });

  if (count === 0) {
    return { ok: false, error: "That decision does not belong to this school." };
  }

  refresh(access.school.id);
  return { ok: true };
}

/**
 * Takes a decision for a student below the red line, in the current term.
 * The term is the server's; the points, the red line and whether the student
 * is below it are read under a lock in `takeDecision`.
 */
export async function recordDecisionAction(
  schoolId: string,
  formData: FormData,
): Promise<DecisionActionResult> {
  const { access, error } = await deciderAccess(
    schoolId,
    "Only a school administrator or a Discipline manager can take a decision.",
  );

  if (!access) {
    return { ok: false, error };
  }

  const parsed = recordDecisionSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const { school, user } = access;
  const { term } = await getAcademicContext(school.id);

  if (!term) {
    return { ok: false, error: "No term is currently set for this school." };
  }

  // Texting Parent 1 (stage 3): only while Messaging is on for the school,
  // whatever the form asks. An administrator's own wording is checked before
  // anything is saved, so a refused text never leaves a decision half-done.
  const notify =
    formData.get("notifyGuardian") === "true" && (await canUseFeature(access, "messaging"));
  const edited = notify
    ? await readEditedNotice(access, "discipline", formData.get("smsBody"))
    : ({ ok: true, body: undefined } as const);

  if (!edited.ok) {
    return { ok: false, error: edited.error, fieldErrors: { smsBody: [edited.error] } };
  }

  const result = await takeDecision(prisma, {
    schoolId: school.id,
    termId: term.id,
    decidedById: user.id,
    ...parsed.data,
  });

  if (!result.ok) {
    return {
      ok: false,
      error: result.error,
      fieldErrors: result.field ? { [result.field]: [result.error] } : undefined,
    };
  }

  // After the decision is saved: a failed text never undoes it.
  let notice: DecisionNoticeOutcome | null = null;

  if (notify && result.decisionId) {
    const outcome = await sendDecisionNotice({
      school,
      decisionId: result.decisionId,
      requestedById: user.id,
      body: edited.body,
    });
    notice = outcome.ok ? { ok: true, to: outcome.to } : { ok: false, error: outcome.error };
  }

  refresh(school.id);
  return { ok: true, expelled: result.expelled, notice };
}

/**
 * Texts Parent 1 about a decision already taken, when they were not reached:
 * never texted, or the last text failed. Administrators and monitors, who
 * take decisions; the decision must still stand.
 */
export async function textDecisionParentAction(
  schoolId: string,
  formData: FormData,
): Promise<DecisionNoticeOutcome> {
  const { access, error } = await deciderAccess(
    schoolId,
    "Only a school administrator or a Discipline manager can text a parent about a decision.",
  );

  if (!access) {
    return { ok: false, error };
  }

  if (!(await canUseFeature(access, "messaging"))) {
    return { ok: false, error: "Texting parents is switched off for this school." };
  }

  const decisionId = String(formData.get("decisionId") ?? "");
  const { school, user } = access;
  // Scoped to the resolved school: another school's decision is not found.
  const decision = decisionId ? await findNoticeDecision(school.id, decisionId) : null;

  if (!decision) {
    return { ok: false, error: "That decision was not found." };
  }

  const latest = decision.smsMessages[0]?.status ?? null;

  if (!canTextParentLater(latest)) {
    return { ok: false, error: "Parent 1 has already been texted about this decision." };
  }

  // Again after a failure is a resend, paused while Pindo sends; a first text is not.
  if (latest !== null && !(await canResendSms(access.isMonitor))) {
    return { ok: false, error: RESEND_PAUSED };
  }

  // A resend is recorded under, and carries the number of, the original sender.
  const sender = await decisionNoticeSender(school.id, decision.id, user.id);
  const edited = await readEditedNotice(access, "discipline", formData.get("smsBody"), sender);

  if (!edited.ok) {
    return edited;
  }

  const outcome = await sendDecisionNotice({
    school,
    decisionId: decision.id,
    requestedById: sender,
    body: edited.body,
  });

  refresh(school.id);

  return outcome.ok ? { ok: true, to: outcome.to } : { ok: false, error: outcome.error };
}

/**
 * Deletes a decision (softly; who and when are kept). Deleting one that
 * expelled gives the student back their earlier status.
 */
export async function deleteDecisionAction(
  schoolId: string,
  decisionId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { access } = await deciderAccess(schoolId);

  if (!access) {
    return { ok: false, error: "That decision was not found." };
  }

  const result = await deleteDecision(prisma, {
    schoolId: access.school.id,
    decisionId,
    deletedById: access.user.id,
    wording: wordingFor(access.school),
  });

  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  refresh(access.school.id);
  return { ok: true };
}

/**
 * Undo expulsion (2026-11-28): administrators, System Monitors and Discipline managers, from the
 * student's discipline page, their profile, or the class's Expelled list.
 * The message says what came back, and why the class did not when it did not.
 */
export async function undoExpulsionAction(
  schoolId: string,
  studentId: string,
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const { access, error } = await deciderAccess(
    schoolId,
    "Only a school administrator or a Discipline manager can undo an expulsion.",
  );

  if (!access) {
    return { ok: false, error };
  }

  const result = await undoExpulsion(prisma, {
    schoolId: access.school.id,
    studentId,
    undoneById: access.user.id,
    wording: wordingFor(access.school),
  });

  if (!result.ok) {
    return result;
  }

  refresh(access.school.id);

  const { restored } = result;
  const status = STUDENT_STATUS_LABELS[restored.status];

  return {
    ok: true,
    message: restored.className
      ? `Expulsion undone: ${status} again, and back in ${restored.className}.`
      : `Expulsion undone: ${status} again. ${restored.classNote ?? ""}`.trim(),
  };
}
