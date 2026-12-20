import { deliverAccountLink, type LinkDelivery } from "@/lib/account-link-delivery";
import {
  issuePasswordResetLink,
  type IssuedAccountLink,
} from "@/lib/account-links";
import { prisma } from "@/lib/db";
import { unusablePasswordHash } from "@/lib/passwords";

export type ResetPasswordResult =
  | { ok: true; link: IssuedAccountLink; delivery: LinkDelivery }
  | { ok: false; error: string };

/**
 * Resets an account's password: the old one stops working at once, the
 * account goes back behind the change-password gate, and a RESET link is
 * issued for its holder to choose a new one (`issuePasswordResetLink`), then
 * sent to them by email, or by SMS from `schoolId`'s wallet.
 *
 * Callers decide *whether* the reset is allowed; this only performs it.
 */
export async function issueResetLink(
  userId: string,
  issuedById: string,
  /** The school whose wallet pays for an SMS; null for a System Monitor. */
  schoolId: string | null,
): Promise<ResetPasswordResult> {
  // Hashed before the write, so no connection is held for bcrypt's ~100ms.
  const hash = await unusablePasswordHash();

  const result = await issuePasswordResetLink(prisma, {
    userId,
    issuedById,
    unusablePasswordHash: hash,
  });

  if (!result.ok) {
    return result;
  }

  return { ...result, delivery: await deliverAccountLink(result.link, issuedById, schoolId) };
}
