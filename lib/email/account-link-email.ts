// Relative imports, and the client and provider passed in, so
// prisma/verify-account-links.mts can run this exact code with a stub provider.
import type { PrismaClient } from "../generated/prisma/client.ts";
import type { EmailProvider } from "./provider.ts";
import { composeAccountLinkEmail } from "./templates.ts";

/**
 * Emailing an account link to its holder.
 *
 * Called after the link's transaction has committed: an email that fails —
 * or an account with no email — never undoes the account or the link, which
 * is still shown to copy (decision, 2026-10-20). Outbox order, as SMS: the
 * AccountLinkEmail row is written PENDING first, then the send, then its
 * outcome. Never throws.
 */

export type LinkEmailOutcome =
  | { status: "sent"; to: string }
  | { status: "failed"; to: string; reason: string }
  /** The account has no email: the link goes by SMS or by hand. */
  | { status: "no-email" };

export async function emailAccountLink(
  db: PrismaClient,
  provider: EmailProvider,
  input: { accountLinkId: string; url: string; requestedById: string },
): Promise<LinkEmailOutcome> {
  let to: string | null = null;

  try {
    const link = await db.accountLink.findUnique({
      where: { id: input.accountLinkId },
      select: {
        purpose: true,
        expiresAt: true,
        user: {
          select: {
            name: true,
            email: true,
            systemRole: true,
            memberships: {
              where: { isActive: true },
              select: { school: { select: { name: true } } },
              orderBy: { school: { name: "asc" } },
            },
          },
        },
      },
    });

    if (!link) {
      return { status: "failed", to: "", reason: "The link no longer exists." };
    }

    if (!link.user.email) {
      return { status: "no-email" };
    }

    to = link.user.email;

    const email = composeAccountLinkEmail({
      purpose: link.purpose,
      name: link.user.name,
      url: input.url,
      expiresAt: link.expiresAt,
      context:
        link.user.systemRole === "SYSTEM_MONITOR"
          ? "as a System Monitor"
          : link.user.memberships.map((membership) => membership.school.name).join(", ") || null,
    });

    const row = await db.accountLinkEmail.create({
      data: {
        accountLinkId: input.accountLinkId,
        toEmail: to,
        subject: email.subject,
        requestedById: input.requestedById,
      },
      select: { id: true },
    });

    const result = await provider.send({ to, ...email, idempotencyKey: row.id });

    await db.accountLinkEmail.update({
      where: { id: row.id },
      data: result.ok
        ? { status: "SENT", providerMessageId: result.providerMessageId, sentAt: new Date() }
        : { status: "FAILED", failureReason: result.error },
    });

    return result.ok ? { status: "sent", to } : { status: "failed", to, reason: result.error };
  } catch (error) {
    // A database timeout before or after the send. The row, if written, stays
    // PENDING — visible, like a crashed SMS. The link is still on screen.
    console.error("account link email:", error);
    return {
      status: "failed",
      to: to ?? "",
      reason: "The email could not be recorded or sent just now.",
    };
  }
}
