"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { canUseFeature, getFeatureAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  SchoolRole,
  SmsCreditRequestStatus,
  StudentStatus,
} from "@/lib/generated/prisma/enums";
import type { SmsStatus } from "@/lib/generated/prisma/enums";
import { getActiveSmsProviderKind, getSmsProviderFor, isSmsConfigured } from "@/lib/messaging";
import {
  createBroadcast,
  createRetries,
  deliverMessages,
} from "@/lib/messaging/broadcast";
import { runCheckAll, startCheckAll } from "@/lib/messaging/check-all";
import { checkSmsDelivery } from "@/lib/messaging/delivery";
import { planDisciplineResend, resendDisciplineNotice } from "@/lib/messaging/discipline-notice";
import { canResendSms, RESEND_PAUSED } from "@/lib/messaging/resend-policy";
import { readEditedNotice } from "@/lib/messaging/edited-notice";
import type { SendOutcome } from "@/lib/messaging/send";
import { listFailedDisciplineNotices } from "@/lib/queries/messaging";
import { getContactPhone } from "@/lib/queries/schools";
import { wordingFor } from "@/lib/wording";
import {
  BROADCAST_MAX_RECIPIENTS,
  planRecipients,
} from "@/lib/messaging/recipients";
import {
  broadcastSchemaFor,
  creditRequestSchema,
  type BroadcastInput,
} from "@/lib/schemas/messaging";

/**
 * Server Actions for messaging.
 *
 * Broadcasts a school writes itself (the Messaging feature), credit requests,
 * and delivery checks for any message. Guardian notices are sent by the
 * action that records their subject — a violation, a permission — through
 * `recordAndSendSms`, so they share this outbox and provider.
 *
 * Every action here follows the same shape as the rest of the app: resolve the
 * caller's access first, use the school the server returned, and treat every
 * id that arrived from the client as a request rather than a permission.
 *
 * Adding a message type means: a template in `lib/messaging/templates.ts`, and
 * code that gathers its facts and calls `recordAndSendSms`. The outbox
 * bookkeeping and provider handling are not repeated.
 */

const GENERIC_DENIAL = "You do not have access to this school.";
const ADMIN_ONLY = "Only a school administrator can send messages to parents.";

export type CheckDeliveryResult =
  | { ok: true; status: SmsStatus; providerStatus: string | null }
  | { ok: false; error: string };

/**
 * Asks the provider whether one sent message reached the guardian's phone.
 *
 * Any member of the school may ask about a discipline or permission notice —
 * it reads the school's own outbox and changes nothing but that message's
 * delivery fields.
 * Broadcast messages belong to the Messaging feature, which staff cannot see.
 */
export async function checkSmsDeliveryAction(
  schoolId: string,
  smsMessageId: string,
): Promise<CheckDeliveryResult> {
  const access = await getFeatureAccess(schoolId, "messaging");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    const notice = await prisma.smsMessage.findFirst({
      where: { id: smsMessageId, schoolId: access.school.id, broadcastId: null },
      select: { id: true },
    });

    if (!notice) {
      return { ok: false, error: "That message was not found." };
    }
  }

  const outcome = await checkSmsDelivery(access.school.id, smsMessageId);

  if (!outcome.ok) {
    return outcome;
  }

  revalidatePath(
    outcome.accountLinkId
      ? "/system"
      : outcome.broadcastId
      ? `/schools/${access.school.id}/messaging/${outcome.broadcastId}`
      : outcome.permissionId
        ? `/schools/${access.school.id}/permissions`
        : `/schools/${access.school.id}/discipline/students/${outcome.studentId}`,
  );

  return { ok: true, status: outcome.status, providerStatus: outcome.providerStatus };
}

export type CheckAllResult =
  | { ok: true; checking: number; remaining: number }
  | { ok: false; error: string };

/**
 * Check all, on Messaging: asks about every message of the school still
 * Accepted, up to `CHECK_ALL_LIMIT`, after the response (`lib/messaging/check-all.ts`).
 * Administrators and monitors, as the page is theirs.
 */
export async function checkAllSentAction(schoolId: string): Promise<CheckAllResult> {
  const access = await getFeatureAccess(schoolId, "messaging");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return { ok: false, error: "Only a school administrator can check every message." };
  }

  if (!isSmsConfigured()) {
    return { ok: false, error: "Delivery cannot be checked: SMS sending is not set up." };
  }

  const { school } = access;
  const started = await startCheckAll(prisma, school.id);

  if (!started.ok) {
    return started;
  }

  after(() => runCheckAll(checkSmsDelivery, school.id, started.ids));
  revalidatePath(`/schools/${school.id}/messaging`);

  return { ok: true, checking: started.ids.length, remaining: started.remaining };
}

export type SendBroadcastResult =
  | { ok: true; broadcastId: string; recipients: number }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/**
 * Sends a school's own message to the guardians of the students it ticked.
 *
 * Administrators only: every copy is billed, and one press can reach every
 * parent in the school. Staff do not see the Messaging feature at all.
 *
 * The browser sends only the wording and the student ids. The students are
 * re-loaded here, scoped to the resolved school and to active students, and
 * who that actually reaches — numbers, siblings sharing one, the cap — is
 * worked out again from them. An id from another school is simply not found.
 *
 * Returns once every row is written as PENDING; the sending itself runs after
 * the response, and the broadcast page follows it.
 */
export async function sendBroadcastAction(
  schoolId: string,
  input: BroadcastInput,
): Promise<SendBroadcastResult> {
  const access = await getFeatureAccess(schoolId, "messaging");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return { ok: false, error: ADMIN_ONLY };
  }

  const { school, user } = access;
  // Appended to the message, so the length check includes it.
  const contactPhone = await getContactPhone(school.id, user.id);
  const parsed = broadcastSchemaFor(contactPhone).safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the message and the recipients.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const ids = [...new Set(parsed.data.studentIds)];

  const found = await prisma.student.findMany({
    where: { schoolId: school.id, id: { in: ids }, status: StudentStatus.ACTIVE, deletedAt: null },
    select: { id: true, parent1Phone: true },
  });

  if (found.length !== ids.length) {
    return {
      ok: false,
      error:
        "Some of the chosen students are no longer active at this school. Reload the page and choose again.",
    };
  }

  // In the order they were ticked, so a shared number is attached to the
  // same sibling the preview showed.
  const order = new Map(ids.map((id, index) => [id, index]));
  found.sort((a, b) => order.get(a.id)! - order.get(b.id)!);

  const plan = planRecipients(found);

  if (plan.recipients.length === 0) {
    return {
      ok: false,
      error: "None of the chosen students has a Parent 1 number this can dial.",
    };
  }

  if (plan.recipients.length > BROADCAST_MAX_RECIPIENTS) {
    return {
      ok: false,
      error: `That reaches ${plan.recipients.length} parents; one message can go to at most ${BROADCAST_MAX_RECIPIENTS}. Send it to fewer ${wordingFor(school).classes} at a time.`,
    };
  }

  // Read once for the whole broadcast: a switch midway does not split it.
  const provider = await getActiveSmsProviderKind(prisma);

  const created = await createBroadcast(prisma, {
    schoolId: school.id,
    provider,
    body: parsed.data.body,
    requestedById: user.id,
    recipients: plan.recipients.map((recipient) => ({
      studentId: recipient.student.id,
      to: recipient.to,
    })),
  });

  if (!created.ok) {
    return { ok: false, error: created.error };
  }

  const { broadcastId, messages } = created;

  after(() => deliverMessages(prisma, getSmsProviderFor(provider), messages));

  revalidatePath(`/schools/${school.id}/messaging`);

  return {
    ok: true,
    broadcastId,
    recipients: messages.length,
  };
}

export type RetryBroadcastResult =
  | { ok: true; retried: number }
  | { ok: false; error: string };

/** Sends again to every guardian in a broadcast whose latest attempt failed. */
export async function retryBroadcastAction(
  schoolId: string,
  broadcastId: string,
): Promise<RetryBroadcastResult> {
  const access = await getFeatureAccess(schoolId, "messaging");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return { ok: false, error: ADMIN_ONLY };
  }

  if (!(await canResendSms(access.isMonitor))) {
    return { ok: false, error: RESEND_PAUSED };
  }

  const { school } = access;

  // Scoped to the resolved school: another school's broadcast is not found.
  const broadcast = await prisma.smsBroadcast.findFirst({
    where: { id: broadcastId, schoolId: school.id },
    select: { id: true },
  });

  if (!broadcast) {
    return { ok: false, error: "That message was not found." };
  }

  const provider = await getActiveSmsProviderKind(prisma);
  const retries = await createRetries(prisma, school.id, broadcast.id, provider);

  if (!retries.ok) {
    return retries;
  }

  after(() => deliverMessages(prisma, getSmsProviderFor(provider), retries.messages));

  revalidatePath(`/schools/${school.id}/messaging/${broadcast.id}`);

  return { ok: true, retried: retries.messages.length };
}

export type ResendNoticeResult =
  | { ok: true; to: string }
  | { ok: false; error: string };

const MESSAGING_OFF = "Texting parents is switched off for this school.";

/**
 * Texts Parent 1 again about one discipline record whose last text failed.
 *
 * Anyone who can record a violation may, as they may text when recording it:
 * from the student's discipline history, and administrators from the failed
 * list on Messaging. `resendDisciplineNotice` decides again that it failed.
 */
export async function resendDisciplineNoticeAction(
  schoolId: string,
  disciplineRecordId: string,
  /** An administrator's own wording instead (2026-10-30); checked here. */
  smsBody?: string,
): Promise<ResendNoticeResult> {
  const access = await getFeatureAccess(schoolId, "discipline");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (!(await canUseFeature(access, "messaging"))) {
    return { ok: false, error: MESSAGING_OFF };
  }

  if (!(await canResendSms(access.isMonitor))) {
    return { ok: false, error: RESEND_PAUSED };
  }

  let body: string | undefined;

  if (smsBody !== undefined) {
    // An edited text ends with the original sender's number, as the resend
    // is recorded under them.
    const plan = await planDisciplineResend(access.school, disciplineRecordId);

    if (!plan.ok) {
      return plan;
    }

    const edited = await readEditedNotice(access, "discipline", smsBody, plan.senderId);

    if (!edited.ok) {
      return edited;
    }

    body = edited.body;
  }

  const outcome = await resendDisciplineNotice({
    school: access.school,
    disciplineRecordId,
    body,
  });

  revalidatePath(`/schools/${access.school.id}/discipline`, "layout");
  revalidatePath(`/schools/${access.school.id}/messaging`);

  return outcome.ok ? { ok: true, to: outcome.to } : { ok: false, error: outcome.error };
}

export type ResendAllResult =
  | { ok: true; sent: number; notSent: number; firstError: string | null }
  | { ok: false; error: string };

/**
 * Texts Parent 1 again about every discipline record whose last text failed
 * in the last 7 days (`listFailedDisciplineNotices`), up to
 * `FAILED_NOTICES_LIMIT`. Administrators only, from Messaging: one
 * press can spend many SMS.
 *
 * Each goes through `resendDisciplineNotice`, so each is checked, charged and
 * recorded as a single resend is; four at a time, as broadcasts are sent.
 * One that is refused (no number, the wallet ran out) does not stop the rest.
 */
export async function resendFailedDisciplineNoticesAction(
  schoolId: string,
): Promise<ResendAllResult> {
  const access = await getFeatureAccess(schoolId, "messaging");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return { ok: false, error: ADMIN_ONLY };
  }

  if (!(await canUseFeature(access, "discipline"))) {
    return { ok: false, error: "Discipline is switched off for this school." };
  }

  if (!(await canResendSms(access.isMonitor))) {
    return { ok: false, error: RESEND_PAUSED };
  }

  const { school } = access;
  const { notices } = await listFailedDisciplineNotices(school.id);

  if (notices.length === 0) {
    return { ok: false, error: "No discipline text is waiting to be sent again." };
  }

  const outcomes: SendOutcome[] = [];

  for (let start = 0; start < notices.length; start += 4) {
    outcomes.push(
      ...(await Promise.all(
        notices.slice(start, start + 4).map((notice) =>
          resendDisciplineNotice({ school, disciplineRecordId: notice.record.id }),
        ),
      )),
    );
  }

  revalidatePath(`/schools/${school.id}/discipline`, "layout");
  revalidatePath(`/schools/${school.id}/messaging`);

  const sent = outcomes.filter((outcome) => outcome.ok).length;
  const firstError = outcomes.find((outcome) => !outcome.ok);

  return {
    ok: true,
    sent,
    notSent: outcomes.length - sent,
    firstError: firstError && !firstError.ok ? firstError.error : null,
  };
}

export type RequestCreditResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const ALREADY_PENDING =
  "This school already has a request waiting for approval. Wait for the System Monitor to decide it before asking again.";

/**
 * Asks the System Monitor for SMS for the school's wallet.
 *
 * Administrators only, like sending. One open request per school: a second is
 * refused here, and by a partial unique index if two land at once.
 */
export async function requestCreditAction(
  schoolId: string,
  formData: FormData,
): Promise<RequestCreditResult> {
  const access = await getFeatureAccess(schoolId, "messaging");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return {
      ok: false,
      error: "Only a school administrator can ask for more messages.",
    };
  }

  const parsed = creditRequestSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const { school, user } = access;

  const pending = await prisma.smsCreditRequest.findFirst({
    where: { schoolId: school.id, status: SmsCreditRequestStatus.PENDING },
    select: { id: true },
  });

  if (pending) {
    return { ok: false, error: ALREADY_PENDING };
  }

  try {
    await prisma.smsCreditRequest.create({
      data: {
        schoolId: school.id,
        requestedQuantity: parsed.data.quantity,
        note: parsed.data.note ?? null,
        requestedById: user.id,
      },
    });
  } catch (error) {
    // The partial unique index: another request landed in between.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { ok: false, error: ALREADY_PENDING };
    }

    throw error;
  }

  revalidatePath(`/schools/${school.id}/messaging`);
  revalidatePath("/system");

  return { ok: true };
}

