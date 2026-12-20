import { prisma } from "@/lib/db";
import { recordAndSendSms, type SendOutcome } from "@/lib/messaging/send";
import { composeDecisionNotice, smsDate } from "@/lib/messaging/templates";
import { getContactPhone } from "@/lib/queries/schools";

/**
 * Texting Parent 1 about a decision taken below the red line (2026-11-28),
 * as permissions are texted: opt-in when taking it, or from the decision
 * afterwards when the parent was not reached. Always after the decision is
 * saved, so a failed text never undoes it.
 */

/** The standard text, ending with the sender's number. */
export async function composeDecisionText({
  school,
  studentName,
  decisionName,
  startsOn,
  endsOn,
  points,
  senderId,
}: {
  school: { id: string; name: string };
  studentName: string;
  decisionName: string;
  startsOn: Date | null;
  endsOn: Date | null;
  points: number;
  senderId: string;
}) {
  return composeDecisionNotice({
    schoolName: school.name,
    contactPhone: await getContactPhone(school.id, senderId),
    studentName,
    decisionName,
    startsOn: startsOn && endsOn ? smsDate(startsOn) : null,
    endsOn: startsOn && endsOn ? smsDate(endsOn) : null,
    points,
  });
}

/**
 * Who a text about a decision is from: whoever sent the first one about it,
 * so a resend carries the original sender's number, as for permissions.
 */
export async function decisionNoticeSender(
  schoolId: string,
  decisionId: string,
  presser: string,
): Promise<string> {
  const latest = await prisma.smsMessage.findFirst({
    where: { schoolId, disciplineDecisionId: decisionId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { requestedById: true },
  });

  return latest?.requestedById ?? presser;
}

/** A standing decision as its text needs it, inside the school. */
export function findNoticeDecision(schoolId: string, decisionId: string) {
  return prisma.disciplineDecision.findFirst({
    where: { id: decisionId, schoolId, deletedAt: null, student: { deletedAt: null } },
    select: {
      id: true,
      studentId: true,
      pointsAtDecision: true,
      startsOn: true,
      endsOn: true,
      decisionType: { select: { name: true } },
      student: { select: { name: true, parent1Phone: true } },
      smsMessages: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { status: true },
      },
    },
  });
}

/**
 * Texts Parent 1 about one decision. `body` is an administrator's own
 * wording, already checked (`readEditedNotice`); without it the standard
 * text is composed. The caller passes the school the server resolved.
 */
export async function sendDecisionNotice({
  school,
  decisionId,
  requestedById,
  body,
}: {
  school: { id: string; name: string };
  decisionId: string;
  requestedById: string;
  body?: string;
}): Promise<SendOutcome> {
  const decision = await findNoticeDecision(school.id, decisionId);

  if (!decision) {
    return { ok: false, error: "That decision was not found.", messageId: null };
  }

  return recordAndSendSms({
    schoolId: school.id,
    studentId: decision.studentId,
    subject: { disciplineDecisionId: decision.id },
    rawPhone: decision.student.parent1Phone,
    isEdited: body !== undefined,
    body:
      body ??
      (await composeDecisionText({
        school,
        studentName: decision.student.name,
        decisionName: decision.decisionType.name,
        startsOn: decision.startsOn,
        endsOn: decision.endsOn,
        points: decision.pointsAtDecision,
        senderId: requestedById,
      })),
    requestedById,
  });
}
