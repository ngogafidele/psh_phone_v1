// Relative imports, and the database client passed in:
// `prisma/verify-sms-provider.mts` and the unit tests run this under plain node.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { SmsProviderKind, SmsStatus } from "../generated/prisma/enums.ts";
import type { PindoDeliveryReport } from "./pindo.ts";
import { toDeliveryState, type DeliveryStatusResult } from "./provider.ts";

/**
 * What a provider's answer about delivery does to a message — whether it was
 * asked for (`checkSmsDelivery`) or pushed to us (Pindo's webhook).
 */

type Update = {
  status?: SmsStatus;
  providerStatus: string | null;
  deliveredAt?: Date;
  failureReason?: string;
};

/** Pure: what a provider answer does to the row. */
export function deliveryUpdate(result: Extract<DeliveryStatusResult, { ok: true }>, now: Date): Update {
  switch (result.state) {
    case "delivered":
      return {
        status: SmsStatus.DELIVERED,
        providerStatus: result.providerStatus,
        deliveredAt: result.deliveredAt ?? now,
      };
    case "failed":
      return {
        status: SmsStatus.FAILED,
        providerStatus: result.providerStatus,
        failureReason:
          result.detail ?? "The network reported the message as undelivered.",
      };
    default:
      // queued, sent, or a word we do not know: recorded, nothing decided.
      return { providerStatus: result.providerStatus };
  }
}

/**
 * Applies one Pindo delivery report. Only a Pindo message still SENT moves,
 * found by its Pindo id, so a report cannot touch another provider's message
 * or flip a final state back. A report for a message this server never sent —
 * the other server's, on the shared account — matches nothing and is ignored.
 *
 * `statusCheckedAt` is not set: a report that settles nothing (ACCEPTED) must
 * not delay the sweep's fallback check. Returns how many rows moved, 0 or 1.
 */
export async function applyPindoReport(
  db: PrismaClient,
  report: PindoDeliveryReport,
  now: Date,
): Promise<number> {
  const update = deliveryUpdate(
    {
      ok: true,
      state: toDeliveryState(report.status),
      providerStatus: report.status,
      detail: null,
      deliveredAt: null,
    },
    now,
  );

  const { count } = await db.smsMessage.updateMany({
    where: {
      provider: SmsProviderKind.PINDO,
      providerMessageId: report.smsId,
      status: SmsStatus.SENT,
    },
    data: update,
  });

  return count;
}
