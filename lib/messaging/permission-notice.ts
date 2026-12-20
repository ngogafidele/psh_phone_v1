import { prisma } from "@/lib/db";
import { recordAndSendSms, type SendOutcome } from "@/lib/messaging/send";
import { composePermissionNotice, smsDateTime } from "@/lib/messaging/templates";
import { getContactPhone } from "@/lib/queries/schools";

/**
 * The standard text about a permission, ending with the sender's number. One
 * builder for a saved permission and for a form not yet saved (the preview an
 * administrator edits, 2026-10-30).
 */
export async function composePermissionText({
  school,
  studentName,
  destination,
  reason,
  departsAt,
  returnsBy,
  senderId,
}: {
  school: { id: string; name: string };
  studentName: string;
  destination: string;
  reason: string;
  departsAt: Date;
  returnsBy: Date;
  senderId: string;
}) {
  return composePermissionNotice({
    schoolName: school.name,
    // The sender: the granter, whoever pressed Text Parent 1 later, or for a
    // resend the original sender (`permissionNoticeSender`).
    contactPhone: await getContactPhone(school.id, senderId),
    studentName,
    destination,
    reason,
    departsAt: smsDateTime(departsAt),
    returnsBy: smsDateTime(returnsBy),
  });
}

/**
 * Who a text about a permission is from (2026-11-03, decided with the user):
 * whoever sent the first text about it, so a resend after a failure is
 * recorded under — and carries the number of — the original sender, not the
 * person who pressed Text again. With no earlier text, `presser`. Each attempt
 * copies it from the one before, so the latest one carries it.
 */
export async function permissionNoticeSender(
  schoolId: string,
  permissionId: string,
  presser: string,
): Promise<string> {
  const latest = await prisma.smsMessage.findFirst({
    where: { schoolId, permissionId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { requestedById: true },
  });

  return latest?.requestedById ?? presser;
}

/** A permission as its text needs it, inside the school. */
export function findNoticePermission(schoolId: string, permissionId: string) {
  return prisma.studentPermission.findFirst({
    where: { id: permissionId, schoolId, student: { deletedAt: null } },
    include: {
      student: { select: { name: true, parent1Phone: true } },
    },
  });
}

/**
 * Texts a student's Parent 1 about one permission to leave.
 *
 * Opt-in, chosen by a member of the school: the "Text Parent 1" box when
 * granting, or the button on the permission afterwards. Called only once the
 * permission is saved, so a failed send never undoes it.
 *
 * `body` is an administrator's own wording, already checked
 * (`composeEditedNotice`); without it the standard text is composed.
 *
 * The caller has resolved school access already and passes the school the
 * server returned; the permission is looked up inside that school.
 */
export async function sendPermissionNotice({
  school,
  permissionId,
  requestedById,
  body,
}: {
  school: { id: string; name: string };
  permissionId: string;
  requestedById: string;
  body?: string;
}): Promise<SendOutcome> {
  const permission = await findNoticePermission(school.id, permissionId);

  if (!permission) {
    return { ok: false, error: "That permission was not found.", messageId: null };
  }

  return recordAndSendSms({
    schoolId: school.id,
    studentId: permission.studentId,
    subject: { permissionId: permission.id },
    rawPhone: permission.student.parent1Phone,
    isEdited: body !== undefined,
    body:
      body ??
      (await composePermissionText({
        school,
        studentName: permission.student.name,
        destination: permission.destination,
        reason: permission.reason,
        departsAt: permission.departsAt,
        returnsBy: permission.returnsBy,
        senderId: requestedById,
      })),
    requestedById,
  });
}
