import { prisma } from "@/lib/db";
import { SmsStatus } from "@/lib/generated/prisma/enums";
import { getSmsProviderFor } from "@/lib/messaging";
import { deliveryUpdate } from "@/lib/messaging/delivery-report";

/**
 * Finding out whether a sent message actually arrived.
 *
 * SwiftQom's send only means "queued". Their docs mention a delivery callback
 * but never describe its payload or how it is authenticated, so rather than
 * expose a public route that anyone could post "delivered" to, delivery is
 * polled by the provider's message id, one message at a time: when someone
 * presses Check, and automatically after sending (`delivery-sweep.ts`).
 *
 * Pindo pushes delivery reports to a webhook guarded by a secret
 * (`app/api/webhooks/pindo/[secret]/route.ts`), which applies them with
 * `deliveryUpdate` too; this polling is its fallback. Each message is asked
 * of the provider that sent it, whichever is active now.
 *
 * DELIVERED and FAILED are final. A message still queued or sent stays SENT,
 * with the provider's own word kept in `providerStatus`.
 *
 * Callers resolve school access first and pass the school the server returned.
 */

/**
 * Checking again inside this window returns what is already known instead of
 * spending a request: the provider allows 1,000 an hour for the whole account.
 */
const RECHECK_AFTER_MS = 15_000;

export type DeliveryCheckOutcome =
  | {
      ok: true;
      status: SmsStatus;
      providerStatus: string | null;
      /** Which page shows this message, for revalidation. */
      studentId: string | null;
      broadcastId: string | null;
      permissionId: string | null;
      accountLinkId: string | null;
    }
  | { ok: false; error: string };

export async function checkSmsDelivery(
  schoolId: string,
  smsMessageId: string,
): Promise<DeliveryCheckOutcome> {
  // Scoped to the resolved school: another school's message is not found.
  const message = await prisma.smsMessage.findFirst({
    where: { id: smsMessageId, schoolId },
    select: {
      id: true,
      studentId: true,
      broadcastId: true,
      permissionId: true,
      accountLinkId: true,
      toPhone: true,
      status: true,
      provider: true,
      providerMessageId: true,
      providerStatus: true,
      statusCheckedAt: true,
    },
  });

  if (!message) {
    return { ok: false, error: "That message was not found." };
  }

  if (message.status !== SmsStatus.SENT) {
    // Final, or never handed over: there is nothing for the provider to add.
    return {
      ok: true,
      status: message.status,
      providerStatus: message.providerStatus,
      studentId: message.studentId,
      broadcastId: message.broadcastId,
      permissionId: message.permissionId,
      accountLinkId: message.accountLinkId,
    };
  }

  const provider = getSmsProviderFor(message.provider);

  if (!message.providerMessageId || !provider.checkDelivery) {
    return {
      ok: false,
      error:
        "Delivery cannot be checked for this message — the provider gave no message id for it.",
    };
  }

  const now = new Date();

  if (
    message.statusCheckedAt &&
    now.getTime() - message.statusCheckedAt.getTime() < RECHECK_AFTER_MS
  ) {
    return {
      ok: true,
      status: message.status,
      providerStatus: message.providerStatus,
      studentId: message.studentId,
      broadcastId: message.broadcastId,
      permissionId: message.permissionId,
      accountLinkId: message.accountLinkId,
    };
  }

  const result = await provider.checkDelivery({
    providerMessageId: message.providerMessageId,
    to: message.toPhone,
  });

  if (!result.ok) {
    await prisma.smsMessage.update({
      where: { id: message.id },
      data: { statusCheckedAt: now },
    });

    return { ok: false, error: result.error };
  }

  const update = deliveryUpdate(result, now);

  // Conditional on still being SENT, so two checks racing cannot flip a final
  // state back.
  await prisma.smsMessage.updateMany({
    where: { id: message.id, status: SmsStatus.SENT },
    data: { ...update, statusCheckedAt: now },
  });

  return {
    ok: true,
    status: update.status ?? message.status,
    providerStatus: update.providerStatus,
    studentId: message.studentId,
    broadcastId: message.broadcastId,
    permissionId: message.permissionId,
    accountLinkId: message.accountLinkId,
  };
}
