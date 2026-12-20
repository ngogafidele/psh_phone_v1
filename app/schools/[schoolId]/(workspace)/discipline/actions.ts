"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";

import { setCurrentTerm } from "@/lib/academic-calendar";
import { canUseFeature, getFeatureAccess } from "@/lib/authz";
import { DISCIPLINE_STARTING_POINTS, TRANSACTION_OPTIONS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { SchoolRole, StudentStatus, ViolationCategory } from "@/lib/generated/prisma/enums";
import { sendDisciplineNotice } from "@/lib/messaging/discipline-notice";
import {
  agreedToClassSms,
  canBeTexted,
  planClassSms,
  type ClassSmsPlan,
} from "@/lib/messaging/class-notice";
import type { SendOutcome } from "@/lib/messaging/send";
import { insufficientMessage, walletBalance } from "@/lib/messaging/wallet";
import { readEditedNotice } from "@/lib/messaging/edited-notice";
import { wordingFor, type Wording } from "@/lib/wording";
import { getAcademicContext } from "@/lib/queries/academic";
import { COUNTED_RECORDS } from "@/lib/queries/discipline";
import { canManageDiscipline, canManageViolations } from "@/lib/queries/staff";
import {
  CLASS_DEDUCTION_VIOLATION_NAME,
  OTHER_REASON_OPTION,
  classDeductionKey,
} from "@/lib/discipline";
import {
  classViolationSchema,
  editClassDeductionSchema,
  editRecordSchema,
  recordViolationSchema,
  redLineSchema,
  toUtcDate,
  toggleViolationSchema,
  updateViolationSchema,
  violationSchema,
} from "@/lib/schemas/discipline";

/**
 * Mutations for the Discipline feature.
 */

export type ActionResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/** What happened to the guardian notice, when one was asked for. */
export type GuardianNoticeOutcome =
  | { ok: true; to: string }
  | { ok: false; error: string };

export type RecordViolationResult =
  | {
      ok: true;
      current: number;
      deducted: number;
      applied: number;
      notice: GuardianNoticeOutcome | null;
    }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const GENERIC_DENIAL = "You do not have access to this school.";
const VIOLATIONS_ONLY = "Only a school administrator, a matron or a patron can change the violations.";

function isUniqueViolation(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

function fieldErrorsOf(error: z.ZodError<unknown>) {
  return error.flatten().fieldErrors as Record<string, string[]>;
}

// ---------------------------------------------------------------------------
// Violations configuration
// ---------------------------------------------------------------------------

/**
 * The columns for the decision a violation comes with (2026-11-28): the id
 * and the relation's own copy of the school, or both null for none. Null
 * when the form named a decision that is not this school's.
 */
async function violationDecisionColumns(schoolId: string, decisionTypeId: string | null) {
  if (!decisionTypeId) {
    return { decisionTypeId: null, decisionTypeSchoolId: null };
  }

  // A retired decision may stay on a violation (as edited, unchanged); a
  // record proposes it only while it is offered (`proposalColumns`).
  const type = await prisma.disciplineDecisionType.findFirst({
    where: { id: decisionTypeId, schoolId },
    select: { id: true },
  });

  return type ? { decisionTypeId: type.id, decisionTypeSchoolId: schoolId } : null;
}

/** What a record needs from its violation, including the decision it proposes. */
const VIOLATION_FOR_RECORD = {
  id: true,
  defaultDeduction: true,
  isActive: true,
  decisionTypeId: true,
  decisionType: { select: { isActive: true } },
} as const;

/**
 * The decision a new or edited record proposes (2026-11-28), snapshotted on
 * it: its violation's decision while that decision is still offered, or none.
 */
function proposalColumns(
  violation: { decisionTypeId: string | null; decisionType: { isActive: boolean } | null },
  schoolId: string,
) {
  return violation.decisionTypeId && violation.decisionType?.isActive
    ? { proposedDecisionTypeId: violation.decisionTypeId, proposedDecisionTypeSchoolId: schoolId }
    : { proposedDecisionTypeId: null, proposedDecisionTypeSchoolId: null };
}

const UNKNOWN_DECISION = {
  ok: false as const,
  error: "That decision is not one this school offers.",
  fieldErrors: { decisionTypeId: ["Choose one of the school's decisions."] },
};

export async function createViolationAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "discipline");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  // Configuring the tariff is administrative (and, since 2026-12-10, the
  // matron's and patron's); recording against it is not.
  if (!(await canManageViolations(access))) {
    return { ok: false, error: VIOLATIONS_ONLY };
  }

  const parsed = violationSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: fieldErrorsOf(parsed.error),
    };
  }

  const { school } = access;
  const { decisionTypeId, ...fields } = parsed.data;
  const decision = await violationDecisionColumns(school.id, decisionTypeId);

  if (!decision) {
    return UNKNOWN_DECISION;
  }

  try {
    await prisma.violation.create({
      data: { schoolId: school.id, ...fields, ...decision },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return {
        ok: false,
        error: "This school already has a violation with that name.",
        fieldErrors: { name: ["That name is already in use."] },
      };
    }

    throw error;
  }

  revalidatePath(`/schools/${school.id}/discipline/violations`);
  revalidatePath(`/schools/${school.id}/discipline`);

  return { ok: true };
}

/**
 * Editing a violation changes what *future* records cost. Existing records keep
 * the `pointsDeducted` copied onto them at the time, so history is unaffected.
 */
export async function updateViolationAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "discipline");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (!(await canManageViolations(access))) {
    return { ok: false, error: VIOLATIONS_ONLY };
  }

  const parsed = updateViolationSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: fieldErrorsOf(parsed.error),
    };
  }

  const { school } = access;
  const { violationId, decisionTypeId, ...fields } = parsed.data;
  const decision = await violationDecisionColumns(school.id, decisionTypeId);

  if (!decision) {
    return UNKNOWN_DECISION;
  }

  // Changing the decision changes what future records propose; each record
  // already made keeps the proposal snapshotted on it.
  const data = { ...fields, ...decision };

  const existing = await prisma.violation.findFirst({
    where: { id: violationId, schoolId: school.id },
    select: { id: true },
  });

  if (!existing) {
    return {
      ok: false,
      error: "That violation does not belong to this school.",
    };
  }

  try {
    await prisma.violation.update({ where: { id: existing.id }, data });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return {
        ok: false,
        error: "This school already has a violation with that name.",
        fieldErrors: { name: ["That name is already in use."] },
      };
    }

    throw error;
  }

  revalidatePath(`/schools/${school.id}/discipline/violations`);

  return { ok: true };
}

/**
 * Retires or restores a violation. Never deletes: the records referencing it
 * must keep resolving, and the foreign key is RESTRICT for exactly that reason.
 */
export async function toggleViolationAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "discipline");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (!(await canManageViolations(access))) {
    return { ok: false, error: VIOLATIONS_ONLY };
  }

  const parsed = toggleViolationSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return { ok: false, error: "That violation could not be identified." };
  }

  const { school } = access;

  const existing = await prisma.violation.findFirst({
    where: { id: parsed.data.violationId, schoolId: school.id },
    select: { id: true, isActive: true },
  });

  if (!existing) {
    return {
      ok: false,
      error: "That violation does not belong to this school.",
    };
  }

  await prisma.violation.update({
    where: { id: existing.id },
    data: { isActive: !existing.isActive },
  });

  revalidatePath(`/schools/${school.id}/discipline/violations`);

  return { ok: true };
}

// ---------------------------------------------------------------------------
// The red line (2026-11-28)
// ---------------------------------------------------------------------------

/**
 * Sets or clears the school's red line: the term score a student must not go
 * under. Administrators and System Monitors only. Nothing about a student is
 * written: who is below is worked out from their records on every read, so a
 * new line applies at once to every term, past ones included.
 */
export async function setRedLineAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "discipline");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (!(await canManageDiscipline(access))) {
    return {
      ok: false,
      error: "Only a school administrator or a Discipline manager can set the red line.",
    };
  }

  const parsed = redLineSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: fieldErrorsOf(parsed.error),
    };
  }

  const { school, user } = access;
  const { redLine } = parsed.data;

  // One row per school (unique on schoolId): the first save creates it.
  await prisma.disciplineSetting.upsert({
    where: { schoolId: school.id },
    create: { schoolId: school.id, redLine, changedById: user.id },
    update: { redLine, changedById: user.id, changedAt: new Date() },
  });

  revalidatePath(`/schools/${school.id}/discipline`, "layout");

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Recording a violation
// ---------------------------------------------------------------------------

/**
 * Records a violation against a student, following §10.5 exactly:
 *
 *   1. authenticate the user
 *   2. verify they are authorised to act in this school
 *   3. verify the student belongs to this school
 *   4. verify the violation belongs to this school
 *   5. verify the term belongs to this school
 *   6. read the configured deduction from the database
 *   7. create the discipline record
 *   8. associate the authenticated user as recordedBy
 *   9. recalculate and return the student's updated points
 *
 * The recorder may lower the deduction, down to 0, but never raise it: the
 * submitted points are capped at the configured deduction read from the
 * violation row (6). What was applied is *copied onto* the record, so editing
 * the violation later changes what future incidents cost without rewriting
 * what already happened.
 */
export async function recordViolationAction(
  schoolId: string,
  formData: FormData,
): Promise<RecordViolationResult> {
  // 1 & 2 — authenticate, and authorise in this school.
  const access = await getFeatureAccess(schoolId, "discipline");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  const parsed = recordViolationSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: fieldErrorsOf(parsed.error),
    };
  }

  const { school, user } = access;
  const {
    studentId,
    violationId,
    occurredAt,
    pointsDeducted,
    notes,
    notifyGuardian,
  } = parsed.data;
  const on = toUtcDate(occurredAt);

  if (on.getTime() > Date.now()) {
    return {
      ok: false,
      error: "A violation cannot be recorded for a future date.",
      fieldErrors: { occurredAt: ["Choose today or an earlier date."] },
    };
  }

  // An administrator's own wording, checked before anything is saved.
  const edited = notifyGuardian
    ? await readEditedNotice(access, "discipline", formData.get("smsBody"))
    : ({ ok: true, body: undefined } as const);

  if (!edited.ok) {
    return { ok: false, error: edited.error, fieldErrors: { smsBody: [edited.error] } };
  }

  // 3 & 4 — both scoped to this school, so another school's id is not found.
  const [student, violation] = await Promise.all([
    prisma.student.findFirst({
      where: { id: studentId, schoolId: school.id, deletedAt: null },
      select: { id: true, name: true, status: true },
    }),
    prisma.violation.findFirst({
      where: { id: violationId, schoolId: school.id },
      // 6 — the configured deduction, read from the database.
      select: VIOLATION_FOR_RECORD,
    }),
  ]);

  if (!student) {
    return { ok: false, error: "That student does not belong to this school." };
  }

  // An expelled student gets no new violations (2026-11-28); their history
  // stays, and records already made can still be edited.
  if (student.status === StudentStatus.EXPELLED) {
    return { ok: false, error: `${student.name} is expelled: no new violations can be recorded.` };
  }

  if (!violation) {
    return {
      ok: false,
      error: "That violation does not belong to this school.",
      fieldErrors: { violationId: ["Choose a violation from this school."] },
    };
  }

  if (!violation.isActive) {
    return {
      ok: false,
      error: "That violation has been retired and cannot be recorded.",
      fieldErrors: { violationId: ["Choose an active violation."] },
    };
  }

  // The recorder may lower the deduction, never raise it: the cap is the
  // configured deduction from the database, not anything the form says.
  if (pointsDeducted > violation.defaultDeduction) {
    return {
      ok: false,
      error: "The points cannot be more than the violation normally deducts.",
      fieldErrors: {
        pointsDeducted: [
          `Enter ${violation.defaultDeduction} or fewer.`,
        ],
      },
    };
  }

  // 5 — the term must be this school's, and must contain the date.
  const term = await prisma.term.findFirst({
    where: {
      schoolId: school.id,
      startDate: { lte: on },
      endDate: { gte: on },
    },
    select: { id: true },
  });

  if (!term) {
    return {
      ok: false,
      error: "No term in this school's calendar covers that date.",
      fieldErrors: { occurredAt: ["Choose a date inside a term."] },
    };
  }

  // 7 & 8 — create the record, attributed to the authenticated user.
  const record = await prisma.disciplineRecord.create({
    data: {
      schoolId: school.id,
      studentId: student.id,
      violationId: violation.id,
      termId: term.id,
      recordedById: user.id,
      pointsDeducted,
      occurredAt: on,
      notes: notes ?? null,
      // The decision its violation comes with, proposed for an administrator.
      ...proposalColumns(violation, school.id),
    },
  });

  // 9 — recalculate from the records and return the new score.
  const aggregate = await prisma.disciplineRecord.aggregate({
    where: { schoolId: school.id, studentId: student.id, termId: term.id, ...COUNTED_RECORDS },
    _sum: { pointsDeducted: true },
  });

  const deducted = aggregate._sum.pointsDeducted ?? 0;

  // Opt-in, chosen by whoever records it. Sent only once the record is saved,
  // and a failure (no SMS left, no number, provider down) never undoes it.
  let notice: GuardianNoticeOutcome | null = null;

  if (notifyGuardian && !(await canUseFeature(access, "messaging"))) {
    // The checkbox is not offered then; this is a form left open while a
    // System Monitor switched Messaging off.
    notice = { ok: false, error: "Texting parents is switched off for this school." };
  } else if (notifyGuardian) {
    const outcome = await sendDisciplineNotice({
      school,
      disciplineRecordId: record.id,
      requestedById: user.id,
      body: edited.body,
    });

    notice = outcome.ok
      ? { ok: true, to: outcome.to }
      : { ok: false, error: outcome.error };
  }

  revalidatePath(`/schools/${school.id}/discipline`);
  revalidatePath(`/schools/${school.id}/discipline/students/${student.id}`);

  return {
    ok: true,
    applied: pointsDeducted,
    deducted,
    current: Math.max(DISCIPLINE_STARTING_POINTS - deducted, 0),
    notice,
  };
}

export type { ClassSmsPlan };

export type ClassViolationResult =
  | {
      ok: true;
      students: number;
      applied: number;
      /** Null when texting was not asked for. */
      notices: { sent: number; notSent: number; firstError: string | null } | null;
    }
  | {
      ok: false;
      error: string;
      fieldErrors?: Record<string, string[]>;
      /**
       * Set when the class already has this violation on this date: nothing
       * was saved, and sending the key back as `confirmDuplicate` records it.
       */
      duplicateKey?: string;
      /**
       * Set when texting was asked for and not yet agreed to: nothing was
       * saved or sent, and sending `messages` back as `confirmSms` does both.
       */
      sms?: ClassSmsPlan;
    };

/**
 * The violation a school's written-reason class deductions go under
 * (`CLASS_DEDUCTION_VIOLATION_NAME`), made the first time it is needed. Retired
 * from the start, so it is not offered when recording an ordinary violation,
 * and worth the full 40 so a record under it can be edited to any figure. Found
 * by name: renamed on the Violations page, the next deduction makes a new one
 * and the old records keep the new name.
 */
async function classDeductionViolation(schoolId: string, w: Wording) {
  return prisma.violation.upsert({
    where: { schoolId_name: { schoolId, name: CLASS_DEDUCTION_VIOLATION_NAME } },
    update: {},
    create: {
      schoolId,
      name: CLASS_DEDUCTION_VIOLATION_NAME,
      category: ViolationCategory.OTHER,
      defaultDeduction: DISCIPLINE_STARTING_POINTS,
      description:
        `Points taken from a whole ${w.class} for a reason written on each record. Made automatically; it is not offered when recording a violation.`,
      isActive: false,
    },
    select: VIOLATION_FOR_RECORD,
  });
}

/**
 * Records one violation for a whole class (2026-11-12): a DisciplineRecord for
 * each student ticked, all written together or not at all.
 *
 *   - Who: school administrators and System Monitors, not staff.
 *   - The same rules as recording for one student: an active violation of this
 *     school, points at most its configured deduction (0 allowed), a date not
 *     in the future and inside a term — here a term of the class's own year.
 *   - Which students: those enrolled in the class now. The class comes from the
 *     page; every submitted student is checked against its roster read here,
 *     and one who is not on it refuses the whole save rather than being
 *     dropped unseen.
 *   - Each record is an ordinary one from then on. They share a
 *     DisciplineClassDeduction row, which is what "Undo" and the "Whole class"
 *     mark read.
 *   - Texting Parent 1 of each student is a choice (asked for 2026-11-12),
 *     and never sent unseen: the first call counts the SMS and saves nothing;
 *     the records are written and the texts sent only by a call that carries
 *     that same count, made again here. Refused when the wallet holds fewer.
 *     The standard text, one SMS each, after the records are saved, so a
 *     failed text never undoes a record.
 *   - Instead of a violation, a reason may be written ("Deliberation"), with
 *     the points to take, 1 to 40: `OTHER_REASON_OPTION` as the violation.
 *     The records go under `classDeductionViolation` with the reason as
 *     their notes.
 */
export async function recordClassViolationAction(
  schoolId: string,
  classId: string,
  formData: FormData,
): Promise<ClassViolationResult> {
  const access = await getFeatureAccess(schoolId, "discipline");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (!(await canManageDiscipline(access))) {
    return {
      ok: false,
      error: `Only a school administrator or a Discipline manager can record a violation for a whole ${wordingFor(access.school).class}.`,
    };
  }

  const parsed = classViolationSchema.safeParse({
    ...Object.fromEntries(formData),
    studentIds: formData.getAll("studentIds"),
  });

  if (!parsed.success) {
    const fieldErrors = fieldErrorsOf(parsed.error);

    return {
      ok: false,
      error: fieldErrors.studentIds?.[0] ?? "Check the highlighted fields.",
      fieldErrors,
    };
  }

  const { school, user } = access;
  const { violationId, occurredAt, pointsDeducted, notes, confirmDuplicate, notifyGuardians, confirmSms } =
    parsed.data;
  const studentIds = [...new Set(parsed.data.studentIds)];
  const on = toUtcDate(occurredAt);

  if (on.getTime() > Date.now()) {
    return {
      ok: false,
      error: "A violation cannot be recorded for a future date.",
      fieldErrors: { occurredAt: ["Choose today or an earlier date."] },
    };
  }

  // A written reason instead of one of the school's violations; the schema has
  // already insisted on the reason and on at least one point.
  const otherReason = violationId === OTHER_REASON_OPTION;

  // All scoped to this school, so another school's id is not found.
  const [entry, chosen, term] = await Promise.all([
    prisma.physicalClass.findFirst({
      where: { id: classId, schoolId: school.id },
      select: { id: true, name: true, academicYearId: true },
    }),
    otherReason
      ? null
      : prisma.violation.findFirst({
          where: { id: violationId, schoolId: school.id },
          select: VIOLATION_FOR_RECORD,
        }),
    prisma.term.findFirst({
      where: { schoolId: school.id, startDate: { lte: on }, endDate: { gte: on } },
      select: { id: true, academicYearId: true },
    }),
  ]);

  if (!entry) {
    return { ok: false, error: `That ${wordingFor(school).class} does not belong to this school.` };
  }

  if (!otherReason) {
    if (!chosen) {
      return {
        ok: false,
        error: "That violation does not belong to this school.",
        fieldErrors: { violationId: ["Choose a violation from this school."] },
      };
    }

    if (!chosen.isActive) {
      return {
        ok: false,
        error: "That violation has been retired and cannot be recorded.",
        fieldErrors: { violationId: ["Choose an active violation."] },
      };
    }

    if (pointsDeducted > chosen.defaultDeduction) {
      return {
        ok: false,
        error: "The points cannot be more than the violation normally deducts.",
        fieldErrors: { pointsDeducted: [`Enter ${chosen.defaultDeduction} or fewer.`] },
      };
    }
  }

  if (!term) {
    return {
      ok: false,
      error: "No term in this school's calendar covers that date.",
      fieldErrors: { occurredAt: ["Choose a date inside a term."] },
    };
  }

  // A class belongs to one academic year; its students were not in it before.
  if (term.academicYearId !== entry.academicYearId) {
    return {
      ok: false,
      error: `That date is outside this ${wordingFor(school).class}'s academic year.`,
      fieldErrors: { occurredAt: [`Choose a date in this ${wordingFor(school).class}'s academic year.`] },
    };
  }

  // The roster as the class's discipline page lists it.
  const enrolments = await prisma.studentClassEnrollment.findMany({
    where: {
      schoolId: school.id,
      classId: entry.id,
      isActive: true,
      student: { deletedAt: null },
    },
    select: { studentId: true },
  });
  const onRoster = new Set(enrolments.map((enrolment) => enrolment.studentId));

  if (studentIds.some((studentId) => !onRoster.has(studentId))) {
    return {
      ok: false,
      error: `The students in ${entry.name} have changed. Close this, and open it again.`,
    };
  }

  // Every record needs a violation, so a written reason goes under the one
  // the school keeps for them, made the first time it is needed. It is the
  // only thing written before the records, and harmless if they are refused.
  const violation = chosen ?? (await classDeductionViolation(school.id, wordingFor(school)));

  // Pressed twice, or recorded already by someone else: asked once, for this
  // violation and date only (and, for a written reason, that same reason).
  // Two real incidents on a day can still be recorded.
  const key = classDeductionKey(violation.id, occurredAt);

  if (confirmDuplicate !== key) {
    const already = await prisma.disciplineRecord.count({
      where: {
        schoolId: school.id,
        violationId: violation.id,
        occurredAt: on,
        classDeduction: { classId: entry.id },
        ...(otherReason ? { notes: notes ?? null } : {}),
        ...COUNTED_RECORDS,
      },
    });

    if (already > 0) {
      return {
        ok: false,
        error: otherReason
          ? `These points were already taken from ${entry.name} on that date for the same reason. Take them again only if that is meant.`
          : `This violation was already recorded for ${entry.name} on that date. Record it again only if it happened again.`,
        duplicateKey: key,
      };
    }
  }

  // Texting the parents: counted and agreed to before anything is written.
  if (notifyGuardians) {
    if (!(await canUseFeature(access, "messaging"))) {
      return { ok: false, error: "Texting parents is switched off for this school." };
    }

    const [parents, wallet] = await Promise.all([
      prisma.student.findMany({
        where: { id: { in: studentIds }, schoolId: school.id },
        select: { parent1Phone: true },
      }),
      walletBalance(prisma, school.id),
    ]);
    const plan = planClassSms(
      parents.map((parent) => parent.parent1Phone),
      wallet.balance,
    );
    const { messages } = plan;

    if (messages === 0) {
      return {
        ok: false,
        error:
          "None of the students ticked has a Parent 1 mobile number to text. Untick Text Parent 1 to record without texting.",
      };
    }

    if (wallet.balance < messages) {
      return { ok: false, error: insufficientMessage(messages, wallet.balance) };
    }

    if (!agreedToClassSms(plan, confirmSms)) {
      return {
        ok: false,
        error: `This will send ${messages} SMS. Confirm below to record and send.`,
        sms: plan,
      };
    }
  }

  // One write: the class's row and every student's record, or nothing.
  const deduction = await prisma.disciplineClassDeduction.create({
    data: {
      schoolId: school.id,
      classId: entry.id,
      recordedById: user.id,
      records: {
        createMany: {
          data: studentIds.map((studentId) => ({
            schoolId: school.id,
            studentId,
            violationId: violation.id,
            termId: term.id,
            recordedById: user.id,
            pointsDeducted,
            occurredAt: on,
            notes: notes ?? null,
            ...proposalColumns(violation, school.id),
          })),
        },
      },
    },
  });

  // The texts, only now that the records stand: four at a time, each through
  // the wallet's lock like any discipline text. A student with no number to
  // text is passed over, as the count the sender agreed to already left out.
  let notices: { sent: number; notSent: number; firstError: string | null } | null = null;

  if (notifyGuardians) {
    const toText = await prisma.disciplineRecord.findMany({
      where: { classDeductionId: deduction.id, schoolId: school.id },
      select: { id: true, student: { select: { parent1Phone: true } } },
    });
    const reachable = toText.filter((record) => canBeTexted(record.student.parent1Phone));
    const outcomes: SendOutcome[] = [];

    for (let start = 0; start < reachable.length; start += 4) {
      outcomes.push(
        ...(await Promise.all(
          reachable.slice(start, start + 4).map((record) =>
            sendDisciplineNotice({
              school,
              disciplineRecordId: record.id,
              requestedById: user.id,
            }).catch(
              (): SendOutcome => ({
                ok: false,
                error: "The text could not be sent. Try Text again on the student's record.",
                messageId: null,
              }),
            ),
          ),
        )),
      );
    }

    const sent = outcomes.filter((outcome) => outcome.ok).length;
    const firstError = outcomes.find((outcome) => !outcome.ok);

    notices = {
      sent,
      notSent: outcomes.length - sent,
      firstError: firstError && !firstError.ok ? firstError.error : null,
    };

    revalidatePath(`/schools/${school.id}/messaging`);
  }

  // The dashboard, the class and every student's page under it.
  revalidatePath(`/schools/${school.id}/discipline`, "layout");

  return { ok: true, students: studentIds.length, applied: pointsDeducted, notices };
}

export type EditClassDeductionResult =
  | { ok: true; students: number }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/**
 * Edits what was recorded for a whole class (2026-11-12, asked for by the
 * user): the violation or written reason, the date, the points and the note,
 * on every student's record from it that still stands.
 *
 *   - Who: school administrators and System Monitors, as recording it.
 *   - The rules of editing one record: only while the records are in the
 *     current term, the new date inside that term and not in the future, the
 *     points at most the violation's deduction, a new violation active (one
 *     the records already carry may stay, retired or not).
 *   - Every record is set to what the form says, including one edited on its
 *     own since. Each record that really changes gets its DisciplineRecordEdit,
 *     as a single edit does, in the same transaction; one already saying so is
 *     left untouched.
 *   - The records are locked for the write, so a single edit made in the same
 *     moment waits, then finds its record changed and says so.
 *   - Deleted records stay deleted, and nobody is added: the students are
 *     those who still carry it. No text to parents.
 */
export async function editClassDeductionAction(
  schoolId: string,
  classDeductionId: string,
  formData: FormData,
): Promise<EditClassDeductionResult> {
  const access = await getFeatureAccess(schoolId, "discipline");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (!(await canManageDiscipline(access))) {
    return {
      ok: false,
      error: `Only a school administrator or a Discipline manager can edit what was recorded for a whole ${wordingFor(access.school).class}.`,
    };
  }

  const parsed = editClassDeductionSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: fieldErrorsOf(parsed.error),
    };
  }

  const { school, user } = access;
  const { violationId, occurredAt, pointsDeducted, notes } = parsed.data;
  const otherReason = violationId === OTHER_REASON_OPTION;
  const on = toUtcDate(occurredAt);

  const { term } = await getAcademicContext(school.id);

  if (!term) {
    return { ok: false, error: "Only violations in the current term can be edited." };
  }

  // Scoped to the school, the current term, and records that still count.
  const standing = {
    classDeductionId,
    schoolId: school.id,
    termId: term.id,
    ...COUNTED_RECORDS,
  };
  const current = await prisma.disciplineRecord.findMany({
    where: standing,
    select: { violationId: true },
  });

  if (current.length === 0) {
    return {
      ok: false,
      error: "That was not found in the current term. It may have been undone.",
    };
  }

  if (on.getTime() > Date.now()) {
    return {
      ok: false,
      error: "A violation cannot be recorded for a future date.",
      fieldErrors: { occurredAt: ["Choose today or an earlier date."] },
    };
  }

  if (on < term.startDate || on > term.endDate) {
    return {
      ok: false,
      error: `The date must stay inside ${term.name}.`,
      fieldErrors: { occurredAt: [`Choose a date in ${term.name}.`] },
    };
  }

  const violation = otherReason
    ? await classDeductionViolation(school.id, wordingFor(school))
    : await prisma.violation.findFirst({
        where: { id: violationId, schoolId: school.id },
        select: VIOLATION_FOR_RECORD,
      });

  if (!violation) {
    return {
      ok: false,
      error: "That violation does not belong to this school.",
      fieldErrors: { violationId: ["Choose a violation from this school."] },
    };
  }

  if (
    !otherReason &&
    !violation.isActive &&
    !current.some((record) => record.violationId === violation.id)
  ) {
    return {
      ok: false,
      error: "That violation has been retired and cannot be recorded.",
      fieldErrors: { violationId: ["Choose an active violation."] },
    };
  }

  if (pointsDeducted > violation.defaultDeduction) {
    return {
      ok: false,
      error: "The points cannot be more than the violation normally deducts.",
      fieldErrors: { pointsDeducted: [`Enter ${violation.defaultDeduction} or fewer.`] },
    };
  }

  const after = {
    violationId: violation.id,
    occurredAt: on,
    pointsDeducted,
    notes: notes ?? null,
  };

  const changed = await prisma.$transaction(async (tx) => {
    // Held to the end of the transaction: a single edit of one of these waits.
    await tx.$queryRaw`
      SELECT id FROM "DisciplineRecord"
      WHERE "classDeductionId" = ${classDeductionId}
        AND "schoolId" = ${school.id}
        AND "deletedAt" IS NULL
      FOR UPDATE`;

    const records = await tx.disciplineRecord.findMany({
      where: standing,
      select: {
        id: true,
        violationId: true,
        occurredAt: true,
        pointsDeducted: true,
        notes: true,
      },
    });

    const differing = records.filter(
      (record) =>
        record.violationId !== after.violationId ||
        record.occurredAt.getTime() !== after.occurredAt.getTime() ||
        record.pointsDeducted !== after.pointsDeducted ||
        record.notes !== after.notes,
    );

    if (differing.length === 0) {
      return 0;
    }

    await tx.disciplineRecord.updateMany({
      where: { id: { in: differing.map((record) => record.id) }, schoolId: school.id },
      data: after,
    });

    // Only where the violation itself changed does the proposal follow it;
    // a changed date or note keeps the decision proposed at recording.
    const violationChanged = differing
      .filter((record) => record.violationId !== after.violationId)
      .map((record) => record.id);

    if (violationChanged.length > 0) {
      await tx.disciplineRecord.updateMany({
        where: { id: { in: violationChanged }, schoolId: school.id },
        data: proposalColumns(violation, school.id),
      });
    }

    await tx.disciplineRecordEdit.createMany({
      data: differing.map((record) => ({
        schoolId: school.id,
        disciplineRecordId: record.id,
        editedById: user.id,
        violationIdBefore: record.violationId,
        violationIdAfter: after.violationId,
        occurredAtBefore: record.occurredAt,
        occurredAtAfter: after.occurredAt,
        pointsBefore: record.pointsDeducted,
        pointsAfter: after.pointsDeducted,
        notesBefore: record.notes,
        notesAfter: after.notes,
      })),
    });

    return differing.length;
  }, TRANSACTION_OPTIONS);

  if (changed === 0) {
    return { ok: false, error: "Nothing was changed." };
  }

  revalidatePath(`/schools/${school.id}/discipline`, "layout");

  return { ok: true, students: changed };
}

export type EditRecordResult =
  | {
      ok: true;
      current: number;
      /** False when only the text to Parent 1 changed. */
      recordChanged: boolean;
      notice: GuardianNoticeOutcome | null;
    }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/**
 * Edits a discipline record (2026-10-27): its violation, date, points and
 * notes, as decided with the user.
 *
 *   - Who: whoever recorded it, an administrator, or a System Monitor.
 *   - When: only while the record's term is the school's current term, and
 *     the new date must fall inside that term, so an edit never moves points
 *     between terms or changes a term already reported.
 *   - The same rules as recording: a date not in the future, points at most
 *     the chosen violation's deduction (read from the database), and a new
 *     violation must be active (an unchanged retired one may stay).
 *   - Every edit is kept (`DisciplineRecordEdit`, before and after) in the same
 *     transaction as the change, which applies only if the record still says
 *     what the editor was shown, so two editors cannot overwrite each other
 *     unseen.
 *   - Parent 1 may be sent a corrected text, only if they were texted about
 *     the record before. An administrator may change only that text: the new
 *     wording is sent and the record is left as it is (2026-11-11).
 */
export async function editDisciplineRecordAction(
  schoolId: string,
  formData: FormData,
): Promise<EditRecordResult> {
  const access = await getFeatureAccess(schoolId, "discipline");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  const parsed = editRecordSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: fieldErrorsOf(parsed.error),
    };
  }

  const { school, user } = access;
  const { recordId, violationId, occurredAt, pointsDeducted, notes, notifyGuardian } =
    parsed.data;
  const on = toUtcDate(occurredAt);

  // An administrator's own wording for the corrected text, checked before
  // anything is saved.
  const edited = notifyGuardian
    ? await readEditedNotice(access, "discipline", formData.get("smsBody"))
    : ({ ok: true, body: undefined } as const);

  if (!edited.ok) {
    return { ok: false, error: edited.error, fieldErrors: { smsBody: [edited.error] } };
  }

  // Scoped to the school, and to records that still count.
  const record = await prisma.disciplineRecord.findFirst({
    where: { id: recordId, schoolId: school.id, ...COUNTED_RECORDS },
    select: {
      id: true,
      studentId: true,
      termId: true,
      recordedById: true,
      violationId: true,
      occurredAt: true,
      pointsDeducted: true,
      notes: true,
      _count: { select: { smsMessages: true } },
    },
  });

  if (!record) {
    return { ok: false, error: "That discipline record was not found." };
  }

  if (record.recordedById !== user.id && !(await canManageDiscipline(access))) {
    return {
      ok: false,
      error:
        "Only whoever recorded this violation, a school administrator or a Discipline manager can edit it.",
    };
  }

  const { term } = await getAcademicContext(school.id);

  if (!term || term.id !== record.termId) {
    return {
      ok: false,
      error: "Only violations in the current term can be edited.",
    };
  }

  if (on.getTime() > Date.now()) {
    return {
      ok: false,
      error: "A violation cannot be recorded for a future date.",
      fieldErrors: { occurredAt: ["Choose today or an earlier date."] },
    };
  }

  if (on < term.startDate || on > term.endDate) {
    return {
      ok: false,
      error: `The date must stay inside ${term.name}.`,
      fieldErrors: { occurredAt: [`Choose a date in ${term.name}.`] },
    };
  }

  const violation = await prisma.violation.findFirst({
    where: { id: violationId, schoolId: school.id },
    select: VIOLATION_FOR_RECORD,
  });

  if (!violation) {
    return {
      ok: false,
      error: "That violation does not belong to this school.",
      fieldErrors: { violationId: ["Choose a violation from this school."] },
    };
  }

  if (!violation.isActive && violation.id !== record.violationId) {
    return {
      ok: false,
      error: "That violation has been retired and cannot be recorded.",
      fieldErrors: { violationId: ["Choose an active violation."] },
    };
  }

  if (pointsDeducted > violation.defaultDeduction) {
    return {
      ok: false,
      error: "The points cannot be more than the violation normally deducts.",
      fieldErrors: {
        pointsDeducted: [`Enter ${violation.defaultDeduction} or fewer.`],
      },
    };
  }

  const after = {
    violationId: violation.id,
    occurredAt: on,
    pointsDeducted,
    notes: notes ?? null,
  };

  const unchanged =
    after.violationId === record.violationId &&
    after.occurredAt.getTime() === record.occurredAt.getTime() &&
    after.pointsDeducted === record.pointsDeducted &&
    after.notes === record.notes;

  // Only the text may change (2026-11-11, asked for by the user): an
  // administrator's new wording is sent with the record left as it is. The
  // same words as the last text would only text the parent twice.
  if (unchanged) {
    const latest =
      edited.body === undefined
        ? null
        : await prisma.smsMessage.findFirst({
            where: { schoolId: school.id, disciplineRecordId: record.id },
            orderBy: { createdAt: "desc" },
            select: { body: true },
          });

    if (edited.body === undefined || latest?.body === edited.body) {
      return { ok: false, error: "Nothing was changed." };
    }
  }

  const saved = unchanged || await prisma.$transaction(async (tx) => {
    // Applies only if the record still says what the editor was shown.
    const { count } = await tx.disciplineRecord.updateMany({
      where: {
        id: record.id,
        schoolId: school.id,
        ...COUNTED_RECORDS,
        termId: term.id,
        violationId: record.violationId,
        occurredAt: record.occurredAt,
        pointsDeducted: record.pointsDeducted,
        notes: record.notes,
      },
      // A new violation brings its own proposed decision (2026-11-28).
      data:
        after.violationId === record.violationId
          ? after
          : { ...after, ...proposalColumns(violation, school.id) },
    });

    if (count === 0) {
      return false;
    }

    await tx.disciplineRecordEdit.create({
      data: {
        schoolId: school.id,
        disciplineRecordId: record.id,
        editedById: user.id,
        violationIdBefore: record.violationId,
        violationIdAfter: after.violationId,
        occurredAtBefore: record.occurredAt,
        occurredAtAfter: after.occurredAt,
        pointsBefore: record.pointsDeducted,
        pointsAfter: after.pointsDeducted,
        notesBefore: record.notes,
        notesAfter: after.notes,
      },
    });

    return true;
  }, TRANSACTION_OPTIONS);

  if (!saved) {
    return {
      ok: false,
      error: "Someone else changed this record just now. Close this and open it again to see their change.",
    };
  }

  const aggregate = await prisma.disciplineRecord.aggregate({
    where: { schoolId: school.id, studentId: record.studentId, termId: term.id, ...COUNTED_RECORDS },
    _sum: { pointsDeducted: true },
  });

  // A corrected text, only to a parent who was texted about it before.
  let notice: GuardianNoticeOutcome | null = null;

  if (notifyGuardian && record._count.smsMessages === 0) {
    notice = { ok: false, error: "Parent 1 was never texted about this violation." };
  } else if (notifyGuardian && !(await canUseFeature(access, "messaging"))) {
    notice = { ok: false, error: "Texting parents is switched off for this school." };
  } else if (notifyGuardian) {
    const outcome = await sendDisciplineNotice({
      school,
      disciplineRecordId: record.id,
      requestedById: user.id,
      corrected: true,
      body: edited.body,
    });

    notice = outcome.ok ? { ok: true, to: outcome.to } : { ok: false, error: outcome.error };
  }

  revalidatePath(`/schools/${school.id}/discipline`, "layout");

  return {
    ok: true,
    current: Math.max(DISCIPLINE_STARTING_POINTS - (aggregate._sum.pointsDeducted ?? 0), 0),
    recordChanged: !unchanged,
    notice,
  };
}

/**
 * Starts a new term for the school.
 *
 * Flips `isCurrent` and nothing else — no discipline record is touched, so
 * every student begins the new term on a full 40 while the previous term's
 * history stays exactly where it was. Settings has the same switch, for any
 * year (`setCurrentTerm`, lib/academic-calendar.ts).
 */
export async function setCurrentTermAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "discipline");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return {
      ok: false,
      error: "Only a school administrator can change the current term.",
    };
  }

  const termId = String(formData.get("termId") ?? "");

  if (!termId) {
    return { ok: false, error: "Choose a term." };
  }

  const { school } = access;

  // The same switch as Settings' Make current: the term and its year together.
  const result = await setCurrentTerm(prisma, school.id, termId);

  if (!result.ok) {
    return { ok: false, error: result.error };
  }

  revalidatePath(`/schools/${school.id}`, "layout");

  return { ok: true };
}
