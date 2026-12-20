import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { SmsStatus } from "@/lib/generated/prisma/enums";
import { getActiveSmsProviderKind, getSmsProviderFor } from "@/lib/messaging";
import { creditsFor } from "@/lib/messaging/broadcast";
import { expectDeliveryCheck } from "@/lib/messaging/delivery-sweep";
import { normaliseRwandanPhone, withAccountHint } from "@/lib/messaging/provider";
import { reserveCredits } from "@/lib/messaging/wallet";

/**
 * The path a single outgoing message takes — a broadcast to many guardians
 * goes through `broadcast.ts` instead, which batches the same steps.
 *
 * Record the intent, attempt the send, reconcile the row. Adding a new kind of
 * message — an attendance notice, a fee reminder — should mean writing a new
 * template and a thin action that calls this, not repeating the outbox
 * bookkeeping and getting the failure handling subtly different each time.
 *
 * The row is written before the attempt on purpose: if the process dies
 * mid-send the intent survives as PENDING, and a school can see that something
 * was meant to go out. Reconciling afterwards is what turns it into SENT or
 * FAILED.
 *
 * Callers are expected to have resolved school access already and to pass the
 * school the server returned, never an id off a request.
 */

export type SendOutcome =
  | { ok: true; to: string; body: string; provider: string; messageId: string }
  | { ok: false; error: string; messageId: string | null };

/**
 * What the message is about. A message is about exactly one thing (a CHECK in
 * the database); a new kind of subject needs its own nullable pair, as
 * `permissionId`/`permissionSchoolId` has in `prisma/schema.prisma`, and a
 * branch in `subjectColumns`.
 */
export type SendSubject =
  | { disciplineRecordId: string }
  | { permissionId: string }
  /** A decision below the red line (2026-11-28). */
  | { disciplineDecisionId: string }
  /** An account link: about a person, not a student, so no studentId. */
  | { accountLinkId: string };

export type SendRequest = {
  schoolId: string;
  /** Null only for an account link (a CHECK holds this). */
  studentId: string | null;
  subject: SendSubject;
  /** As held on the record; normalised here, not by the caller. */
  rawPhone: string | null;
  body: string;
  /**
   * What the row keeps as the body, when it must differ from what is sent:
   * an account link's text with the link masked, since the link must never
   * sit in the database readably. Charged on the body actually sent.
   */
  storedBody?: string;
  /** The body is an administrator's own wording (`SmsMessage.isEdited`). */
  isEdited?: boolean;
  /** Audit: who sent it — for a resend, the original sender (2026-11-03). */
  requestedById: string;
  /**
   * A last check before the row is written, run under the school's lock that
   * every send takes, so two presses at once cannot both pass it. Returns why
   * not to send, or null to go ahead.
   */
  onlyIf?: (tx: Prisma.TransactionClient) => Promise<string | null>;
};

/** The subject's id, with the relation's own copy of the school beside it. */
function subjectColumns(subject: SendSubject, schoolId: string) {
  // A CHECK pins each copy to the row's schoolId. AccountLink is not
  // school-owned, so it has no copy.
  if ("accountLinkId" in subject) {
    return { accountLinkId: subject.accountLinkId };
  }

  if ("disciplineDecisionId" in subject) {
    return {
      disciplineDecisionId: subject.disciplineDecisionId,
      disciplineDecisionSchoolId: schoolId,
    };
  }

  return "disciplineRecordId" in subject
    ? {
        disciplineRecordId: subject.disciplineRecordId,
        disciplineRecordSchoolId: schoolId,
      }
    : { permissionId: subject.permissionId, permissionSchoolId: schoolId };
}

export async function recordAndSendSms(
  request: SendRequest,
): Promise<SendOutcome> {
  if (!request.rawPhone) {
    return {
      ok: false,
      error: "No Parent 1 phone number is on file for this student.",
      messageId: null,
    };
  }

  const to = normaliseRwandanPhone(request.rawPhone);

  if (!to) {
    return {
      ok: false,
      error: `“${request.rawPhone}” is not a phone number this can dial. Correct it on the student's record.`,
      messageId: null,
    };
  }

  const creditsCharged = creditsFor(request.body);
  // Chosen before the row is written, which records it.
  const providerKind = await getActiveSmsProviderKind(prisma);

  // Paid for from the school's wallet: checked and written under the school's
  // lock, so a notice and a broadcast at once cannot spend the same SMS.
  const reserved = await prisma.$transaction(async (tx) => {
    const wallet = await reserveCredits(tx, request.schoolId, creditsCharged);

    if (!wallet.ok) {
      return { ok: false as const, error: wallet.error };
    }

    const refused = request.onlyIf ? await request.onlyIf(tx) : null;

    if (refused) {
      return { ok: false as const, error: refused };
    }

    const message = await tx.smsMessage.create({
      data: {
        schoolId: request.schoolId,
        studentId: request.studentId,
        // The student relation's own copy of the school; a CHECK pins it.
        studentSchoolId: request.studentId ? request.schoolId : null,
        ...subjectColumns(request.subject, request.schoolId),
        toPhone: to,
        body: request.storedBody ?? request.body,
        isEdited: request.isEdited ?? false,
        creditsCharged,
        provider: providerKind,
        requestedById: request.requestedById,
        attempts: 1,
      },
    });

    return { ok: true as const, message };
  }, TRANSACTION_OPTIONS);

  if (!reserved.ok) {
    return { ok: false, error: reserved.error, messageId: null };
  }

  const { message } = reserved;

  const provider = getSmsProviderFor(providerKind);
  const result = await provider.send({ to, body: request.body });
  const error = !result.ok && result.stopsBatch ? withAccountHint(result.error) : null;

  await prisma.smsMessage.update({
    where: { id: message.id },
    data: result.ok
      ? {
          status: SmsStatus.SENT,
          sentAt: new Date(),
          providerMessageId: result.providerMessageId,
          providerStatus: result.providerStatus,
          failureReason: null,
        }
      : { status: SmsStatus.FAILED, failureReason: error ?? result.error },
  });

  if (!result.ok) {
    return { ok: false, error: error ?? result.error, messageId: message.id };
  }

  expectDeliveryCheck();

  return {
    ok: true,
    to,
    body: request.storedBody ?? request.body,
    provider: provider.name,
    messageId: message.id,
  };
}
