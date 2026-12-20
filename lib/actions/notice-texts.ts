"use server";

import { canUseFeature, getFeatureAccess, type SchoolAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import type { SmsStatus } from "@/lib/generated/prisma/enums";
import {
  composeViolationText,
  latestEditedWords,
  planDisciplineResend,
} from "@/lib/messaging/discipline-notice";
import {
  composeDecisionText,
  decisionNoticeSender,
  findNoticeDecision,
} from "@/lib/messaging/decision-notice";
import { canEditNotices } from "@/lib/messaging/edited-notice";
import {
  composePermissionText,
  findNoticePermission,
  permissionNoticeSender,
} from "@/lib/messaging/permission-notice";
import { splitContactLine } from "@/lib/messaging/templates";
import { fromKigaliDateTime } from "@/lib/permissions";
import { getAcademicContext } from "@/lib/queries/academic";
import { getStudentDisciplinePoints } from "@/lib/queries/discipline";
import { getContactPhone } from "@/lib/queries/schools";
import { editRecordSchema, recordViolationSchema, toUtcDate } from "@/lib/schemas/discipline";
import { grantPermissionSchema } from "@/lib/schemas/permissions";

/**
 * Seeing a text before it goes, and every text that went (2026-10-30, asked
 * for by the user): administrators and System Monitors only, about
 * discipline records and permissions. Staff keep the standard text unseen.
 *
 * A preview is the standard text exactly as the send would compose it, from
 * the same builders (`composeViolationText`, `composePermissionText`,
 * `planDisciplineResend`), split into the words an administrator may edit and
 * the `Tel:` line the server always adds. Nothing here writes anything.
 */

export type NoticePreview =
  | {
      ok: true;
      /**
       * What the editor opens with, without a `Tel:` line: the standard
       * text, or the record's own wording (`remembered`).
       */
      words: string;
      /** The standard text without its `Tel:` line; anything else is an edit. */
      standardWords: string;
      /**
       * `words` is the record's latest edited text (2026-11-11), which
       * replaced the standard one, not the standard text.
       */
      remembered: boolean;
      /** The line the standard text ends with. */
      standardLine: string | null;
      /** Whose number an edited text ends with: the sender's (`getContactPhone`). */
      contactPhone: string | null;
    }
  | { ok: false; error: string };

const NOT_ALLOWED = "Only a school administrator can see the text before it goes.";
const MESSAGING_OFF = "Texting parents is switched off for this school.";

async function editorAccess(
  schoolId: string,
  feature: "discipline" | "permissions",
): Promise<{ ok: true; access: SchoolAccess } | { ok: false; error: string }> {
  const access = await getFeatureAccess(schoolId, feature);

  if (!access || !(await canEditNotices(access, feature))) {
    return { ok: false, error: NOT_ALLOWED };
  }

  if (!(await canUseFeature(access, "messaging"))) {
    return { ok: false, error: MESSAGING_OFF };
  }

  return { ok: true, access };
}

/** `senderId`: who the text is recorded as from — for a resend, the original sender. */
async function preview(
  access: SchoolAccess,
  standard: string,
  senderId: string = access.user.id,
  remembered: string | null = null,
): Promise<NoticePreview> {
  const { words, contactLine } = splitContactLine(standard);

  return {
    ok: true,
    words: remembered ?? words,
    standardWords: words,
    remembered: remembered !== null,
    standardLine: contactLine,
    contactPhone: await getContactPhone(access.school.id, senderId),
  };
}

/**
 * The text Record Violation or Edit would send, from the form as it is now:
 * a new record (no `recordId`), or a corrected one (`recordId`).
 *
 * For an edit, a record whose latest text was an administrator's own wording
 * opens on that wording (2026-11-11): the edited text replaced the standard
 * one. `fresh` (Start again from the form) asks for the standard text.
 */
export async function previewViolationNoticeAction(
  schoolId: string,
  formData: FormData,
): Promise<NoticePreview> {
  const gate = await editorAccess(schoolId, "discipline");

  if (!gate.ok) return gate;

  const { access } = gate;
  const { school, user } = access;
  const values = Object.fromEntries(formData);
  const isEdit = typeof values.recordId === "string";
  const parsed = isEdit
    ? editRecordSchema.safeParse(values)
    : recordViolationSchema.safeParse(values);

  if (!parsed.success) {
    return {
      ok: false,
      error: "Choose the violation, the points and the date first.",
    };
  }

  const { violationId, occurredAt, pointsDeducted } = parsed.data;
  const on = toUtcDate(occurredAt);

  let studentId: string;
  let recordId: string | null = null;

  if ("recordId" in parsed.data) {
    const record = await prisma.disciplineRecord.findFirst({
      where: { id: parsed.data.recordId, schoolId: school.id, deletedAt: null },
      select: { id: true, studentId: true },
    });

    if (!record) return { ok: false, error: "That discipline record was not found." };

    studentId = record.studentId;
    recordId = record.id;
  } else {
    studentId = parsed.data.studentId;
  }

  const [student, violation, term] = await Promise.all([
    prisma.student.findFirst({
      where: { id: studentId, schoolId: school.id, deletedAt: null },
      select: { name: true },
    }),
    prisma.violation.findFirst({
      where: { id: violationId, schoolId: school.id },
      select: { name: true },
    }),
    prisma.term.findFirst({
      where: { schoolId: school.id, startDate: { lte: on }, endDate: { gte: on } },
      select: { id: true },
    }),
  ]);

  if (!student) return { ok: false, error: "That student does not belong to this school." };
  if (!violation) return { ok: false, error: "Choose a violation from this school." };
  if (!term) return { ok: false, error: "No term in this school's calendar covers that date." };

  const standard = await composeViolationText({
    school,
    studentId,
    termId: term.id,
    recordId,
    pointsDeducted,
    studentName: student.name,
    violationName: violation.name,
    occurredAt: on,
    corrected: isEdit,
    senderId: user.id,
  });

  const remembered =
    recordId && values.fresh !== "true" ? await latestEditedWords(school.id, recordId) : null;

  return preview(access, standard, user.id, remembered);
}

/** The text Text again would send about a record whose last text failed. */
export async function previewResendNoticeAction(
  schoolId: string,
  disciplineRecordId: string,
): Promise<NoticePreview> {
  const gate = await editorAccess(schoolId, "discipline");

  if (!gate.ok) return gate;

  const plan = await planDisciplineResend(gate.access.school, disciplineRecordId);

  return plan.ok ? preview(gate.access, plan.body, plan.senderId) : plan;
}

/** The text Grant Permission would send, from the form as it is now. */
export async function previewPermissionNoticeAction(
  schoolId: string,
  formData: FormData,
): Promise<NoticePreview> {
  const gate = await editorAccess(schoolId, "permissions");

  if (!gate.ok) return gate;

  const { access } = gate;
  const parsed = grantPermissionSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Choose the student and fill in where, why and when first.",
    };
  }

  const student = await prisma.student.findFirst({
    where: { id: parsed.data.studentId, schoolId: access.school.id, deletedAt: null },
    select: { name: true },
  });

  if (!student) return { ok: false, error: "That student does not belong to this school." };

  const standard = await composePermissionText({
    school: access.school,
    studentName: student.name,
    destination: parsed.data.destination,
    reason: parsed.data.reason,
    // Both already proven parseable by the schema.
    departsAt: fromKigaliDateTime(parsed.data.departsAt)!,
    returnsBy: fromKigaliDateTime(parsed.data.returnsBy)!,
    senderId: access.user.id,
  });

  return preview(access, standard);
}

/** The text Text Parent 1 would send about a permission already granted. */
export async function previewPermissionTextAction(
  schoolId: string,
  permissionId: string,
): Promise<NoticePreview> {
  const gate = await editorAccess(schoolId, "permissions");

  if (!gate.ok) return gate;

  const { access } = gate;
  const [permission, sender] = await Promise.all([
    findNoticePermission(access.school.id, permissionId),
    permissionNoticeSender(access.school.id, permissionId, access.user.id),
  ]);

  if (!permission) return { ok: false, error: "That permission was not found." };

  const standard = await composePermissionText({
    school: access.school,
    studentName: permission.student.name,
    destination: permission.destination,
    reason: permission.reason,
    departsAt: permission.departsAt,
    returnsBy: permission.returnsBy,
    senderId: sender,
  });

  return preview(access, standard, sender);
}

/**
 * The text Take a decision would send, from the form as it is now
 * (2026-11-28): the student's current points, the chosen decision and, when
 * it asks for them, the dates typed.
 */
export async function previewDecisionNoticeAction(
  schoolId: string,
  formData: FormData,
): Promise<NoticePreview> {
  const gate = await editorAccess(schoolId, "discipline");

  if (!gate.ok) return gate;

  const { access } = gate;
  const studentId = String(formData.get("studentId") ?? "");
  const decisionTypeId = String(formData.get("decisionTypeId") ?? "");

  if (!decisionTypeId) return { ok: false, error: "Choose a decision first." };

  const [{ term }, student, type] = await Promise.all([
    getAcademicContext(access.school.id),
    // Scoped to the resolved school: another school's ids find nothing.
    prisma.student.findFirst({
      where: { id: studentId, schoolId: access.school.id, deletedAt: null },
      select: { id: true, name: true },
    }),
    prisma.disciplineDecisionType.findFirst({
      where: { id: decisionTypeId, schoolId: access.school.id },
      select: { name: true, needsDates: true },
    }),
  ]);

  if (!term || !student || !type) return { ok: false, error: "That decision cannot be texted." };

  const date = (key: string) => {
    const value = String(formData.get(key) ?? "");
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? toUtcDate(value) : null;
  };
  const points = await getStudentDisciplinePoints(access.school.id, student.id, term.id);
  const standard = await composeDecisionText({
    school: access.school,
    studentName: student.name,
    decisionName: type.name,
    startsOn: type.needsDates ? date("startsOn") : null,
    endsOn: type.needsDates ? date("endsOn") : null,
    points: points.current,
    senderId: access.user.id,
  });

  return preview(access, standard);
}

/** The text Text Parent 1 would send about a decision already taken. */
export async function previewDecisionTextAction(
  schoolId: string,
  decisionId: string,
): Promise<NoticePreview> {
  const gate = await editorAccess(schoolId, "discipline");

  if (!gate.ok) return gate;

  const { access } = gate;
  const [decision, sender] = await Promise.all([
    findNoticeDecision(access.school.id, decisionId),
    decisionNoticeSender(access.school.id, decisionId, access.user.id),
  ]);

  if (!decision) return { ok: false, error: "That decision was not found." };

  const standard = await composeDecisionText({
    school: access.school,
    studentName: decision.student.name,
    decisionName: decision.decisionType.name,
    startsOn: decision.startsOn,
    endsOn: decision.endsOn,
    points: decision.pointsAtDecision,
    senderId: sender,
  });

  return preview(access, standard, sender);
}

export type NoticeMessage = {
  id: string;
  body: string;
  toPhone: string;
  status: SmsStatus;
  providerStatus: string | null;
  failureReason: string | null;
  creditsCharged: number;
  createdAt: Date;
  sentAt: Date | null;
  deliveredAt: Date | null;
  requestedBy: string;
};

/**
 * Every text about one discipline record or permission, newest first: the
 * words as sent, where to, by whom, and what became of it. Administrators
 * and System Monitors only; it needs the feature, not Messaging, since the
 * texts were already sent.
 */
export async function listNoticeMessagesAction(
  schoolId: string,
  subject:
    | { disciplineRecordId: string }
    | { permissionId: string }
    | { disciplineDecisionId: string },
): Promise<{ ok: true; messages: NoticeMessage[] } | { ok: false; error: string }> {
  const feature = "permissionId" in subject ? "permissions" : "discipline";
  const access = await getFeatureAccess(schoolId, feature);

  if (!access || !(await canEditNotices(access, feature))) {
    return { ok: false, error: "Only a school administrator can read the texts." };
  }

  const messages = await prisma.smsMessage.findMany({
    // Scoped to the resolved school: another school's id finds nothing.
    where:
      "disciplineRecordId" in subject
        ? { schoolId: access.school.id, disciplineRecordId: subject.disciplineRecordId }
        : "disciplineDecisionId" in subject
          ? { schoolId: access.school.id, disciplineDecisionId: subject.disciplineDecisionId }
          : { schoolId: access.school.id, permissionId: subject.permissionId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      body: true,
      toPhone: true,
      status: true,
      providerStatus: true,
      failureReason: true,
      creditsCharged: true,
      createdAt: true,
      sentAt: true,
      deliveredAt: true,
      requestedBy: { select: { name: true } },
    },
  });

  return {
    ok: true,
    messages: messages.map(({ requestedBy, ...message }) => ({
      ...message,
      requestedBy: requestedBy.name,
    })),
  };
}
