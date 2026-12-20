import { prisma } from "@/lib/db";
import { CLASS_DEDUCTION_VIOLATION_NAME, pointsFromDeductions } from "@/lib/discipline";
import { SmsStatus } from "@/lib/generated/prisma/enums";
import { recordAndSendSms, type SendOutcome } from "@/lib/messaging/send";
import { composeGuardianNotice, smsDate, splitContactLine } from "@/lib/messaging/templates";
import { COUNTED_RECORDS } from "@/lib/queries/discipline";
import { getContactPhone } from "@/lib/queries/schools";

/** The record as a text about it needs it. */
async function findNoticeRecord(schoolId: string, disciplineRecordId: string) {
  return prisma.disciplineRecord.findFirst({
    where: { id: disciplineRecordId, schoolId },
    include: {
      student: {
        select: { name: true, parent1Phone: true },
      },
      violation: { select: { name: true } },
    },
  });
}

type NoticeRecord = NonNullable<Awaited<ReturnType<typeof findNoticeRecord>>>;

/** As long as a violation's name may be, so a reason leaves the same room. */
const REASON_IN_TEXT = 80;

/**
 * What a text calls the record. Points taken from a class for a written
 * reason (2026-11-12) sit under one violation named "Class deduction", which
 * tells a parent nothing: the reason itself is named instead.
 */
function noticeViolationName(record: NoticeRecord) {
  const reason = record.notes?.trim();

  return record.violation.name === CLASS_DEDUCTION_VIOLATION_NAME && reason
    ? reason.slice(0, REASON_IN_TEXT)
    : record.violation.name;
}

/**
 * The standard text about a violation, ending with the sender's number. One
 * builder for a saved record and for a form not yet saved (the preview an
 * administrator edits, 2026-10-30), so the two always say the same: the
 * term's other records, plus this one's points.
 */
export async function composeViolationText({
  school,
  studentId,
  termId,
  recordId,
  pointsDeducted,
  studentName,
  violationName,
  occurredAt,
  corrected,
  senderId,
}: {
  school: { id: string; name: string };
  studentId: string;
  termId: string;
  /** The record itself, when saved, so it is counted once. */
  recordId: string | null;
  pointsDeducted: number;
  studentName: string;
  violationName: string;
  occurredAt: Date;
  corrected: boolean;
  senderId: string;
}) {
  // Points across the whole term, not just this record, so the guardian sees
  // where the student actually stands.
  const others = await prisma.disciplineRecord.aggregate({
    where: {
      schoolId: school.id,
      studentId,
      termId,
      // Deleted records give their points back (2026-10-22).
      deletedAt: null,
      ...(recordId ? { id: { not: recordId } } : {}),
    },
    _sum: { pointsDeducted: true },
  });

  return composeGuardianNotice({
    schoolName: school.name,
    contactPhone: await getContactPhone(school.id, senderId),
    studentName,
    violationName,
    pointsDeducted,
    currentPoints: pointsFromDeductions((others._sum.pointsDeducted ?? 0) + pointsDeducted)
      .current,
    occurredOn: smsDate(occurredAt),
    corrected,
  });
}

/** The text about a record as it stands now, ending with the sender's number. */
function composeNotice(
  school: { id: string; name: string },
  record: NoticeRecord,
  corrected: boolean,
  senderId: string,
) {
  return composeViolationText({
    school,
    studentId: record.studentId,
    termId: record.termId,
    recordId: record.id,
    pointsDeducted: record.pointsDeducted,
    studentName: record.student.name,
    violationName: noticeViolationName(record),
    occurredAt: record.occurredAt,
    corrected,
    senderId,
  });
}

/**
 * Texts a student's guardian about one discipline record.
 *
 * Opt-in, chosen by whoever records the violation (the "Text the guardian"
 * box when recording), or by whoever edits it, as a corrected text
 * (`corrected`, 2026-10-27). Called only after the record is saved, so a
 * failed send never undoes the record.
 *
 * `body` is an administrator's own wording, already checked
 * (`composeEditedNotice`); without it the standard text is composed.
 *
 * The caller has resolved school access already and passes the school the
 * server returned; the record is looked up inside that school.
 */
export async function sendDisciplineNotice({
  school,
  disciplineRecordId,
  requestedById,
  corrected = false,
  body,
}: {
  school: { id: string; name: string };
  disciplineRecordId: string;
  requestedById: string;
  corrected?: boolean;
  body?: string;
}): Promise<SendOutcome> {
  const record = await findNoticeRecord(school.id, disciplineRecordId);

  if (!record) {
    return { ok: false, error: "That discipline record was not found.", messageId: null };
  }

  return recordAndSendSms({
    schoolId: school.id,
    studentId: record.studentId,
    subject: { disciplineRecordId: record.id },
    rawPhone: record.student.parent1Phone,
    // The recorder's number, or for a corrected text the editor's.
    body: body ?? (await composeNotice(school, record, corrected, requestedById)),
    isEdited: body !== undefined,
    requestedById,
  });
}

/**
 * The record's own wording, when its latest text was an administrator's
 * (2026-11-11, asked for by the user): an edited SMS replaces the standard
 * text, so the next edit starts from it. Without the `Tel:` line, which the
 * server adds again for whoever sends next. Null when the latest text was
 * the standard one, or there was none.
 */
export async function latestEditedWords(
  schoolId: string,
  disciplineRecordId: string,
): Promise<string | null> {
  const latest = await prisma.smsMessage.findFirst({
    where: { schoolId, disciplineRecordId },
    orderBy: { createdAt: "desc" },
    select: { body: true, isEdited: true },
  });

  return latest?.isEdited ? splitContactLine(latest.body).words : null;
}

type ResendPlan =
  | {
      ok: true;
      record: { id: string; studentId: string; parent1Phone: string | null };
      latestId: string;
      body: string;
      /** `body` is an administrator's own wording, repeated as it was. */
      isEdited: boolean;
      /**
       * Who the resend is from: the failed text's sender, so every attempt is
       * recorded under — and carries the number of — the original sender
       * (2026-11-03, decided with the user), not whoever pressed Text again.
       */
      senderId: string;
    }
  | { ok: false; error: string };

/**
 * What Text again would send about a record, and whether it may: its latest
 * text must have failed. Shared by the send and by the preview an
 * administrator edits (2026-10-30).
 *
 * The same words as the failed text, so the parent reads where the student
 * stood when it was recorded, not a recomputed score. Unless the record was
 * edited after that text was written: its words are then wrong, so the text
 * is composed afresh, and marked corrected when an earlier text did reach the
 * parent.
 */
export async function planDisciplineResend(
  school: { id: string; name: string },
  disciplineRecordId: string,
): Promise<ResendPlan> {
  const record = await prisma.disciplineRecord.findFirst({
    where: { id: disciplineRecordId, schoolId: school.id, ...COUNTED_RECORDS },
    select: {
      id: true,
      studentId: true,
      student: { select: { parent1Phone: true } },
      smsMessages: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          status: true,
          body: true,
          isEdited: true,
          createdAt: true,
          requestedById: true,
        },
      },
    },
  });

  if (!record) {
    return { ok: false, error: "That discipline record was not found." };
  }

  const [latest, ...earlier] = record.smsMessages;

  if (!latest) {
    return { ok: false, error: "Parent 1 was never texted about this record." };
  }

  if (latest.status !== SmsStatus.FAILED) {
    return {
      ok: false,
      error: "The last text about this record did not fail, so it is not sent again.",
    };
  }

  let body = latest.body;
  let isEdited = latest.isEdited;

  const editedSince = await prisma.disciplineRecordEdit.count({
    where: { schoolId: school.id, disciplineRecordId: record.id, editedAt: { gt: latest.createdAt } },
  });

  if (editedSince > 0) {
    const current = await findNoticeRecord(school.id, record.id);

    if (!current) {
      return { ok: false, error: "That discipline record was not found." };
    }

    const reachedBefore = earlier.some((message) => message.status !== SmsStatus.FAILED);
    // Still the failed text's sender's number, as the unchanged words keep it.
    body = await composeNotice(school, current, reachedBefore, latest.requestedById);
    isEdited = false;
  }

  return {
    ok: true,
    record: { id: record.id, studentId: record.studentId, parent1Phone: record.student.parent1Phone },
    latestId: latest.id,
    body,
    isEdited,
    senderId: latest.requestedById,
  };
}

/**
 * Texts Parent 1 again about a record whose latest text failed (asked for
 * 2026-10-27, after SwiftQom's gateway failed a morning of notices): the text
 * `planDisciplineResend` gives, or an administrator's own wording (`body`,
 * 2026-10-30), to Parent 1's number as it is now, so a corrected number is
 * used. A new row: the failed attempt stays on the record, and was refunded
 * by failing.
 */
export async function resendDisciplineNotice({
  school,
  disciplineRecordId,
  body,
}: {
  school: { id: string; name: string };
  disciplineRecordId: string;
  /** Already composed with the original sender's number (`readEditedNotice`). */
  body?: string;
}): Promise<SendOutcome> {
  const plan = await planDisciplineResend(school, disciplineRecordId);

  if (!plan.ok) {
    return { ok: false, error: plan.error, messageId: null };
  }

  const { record, latestId } = plan;

  return recordAndSendSms({
    schoolId: school.id,
    studentId: record.studentId,
    subject: { disciplineRecordId: record.id },
    rawPhone: record.parent1Phone,
    body: body ?? plan.body,
    isEdited: body !== undefined || plan.isEdited,
    requestedById: plan.senderId,
    // FAILED is final, so the failed text still being the latest is enough:
    // a second press that got here first has added a newer one.
    onlyIf: async (tx) => {
      const newest = await tx.smsMessage.findFirst({
        where: { schoolId: school.id, disciplineRecordId: record.id },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });

      return newest?.id === latestId
        ? null
        : "Parent 1 has just been texted again about this record.";
    },
  });
}
