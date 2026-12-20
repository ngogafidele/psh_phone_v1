import "server-only";

import { accountLinkUrl, decryptToken } from "@/lib/account-links";
import { prisma } from "@/lib/db";
import { accountSummary } from "@/lib/account-names";
import type { AccountLinkPurpose } from "@/lib/generated/prisma/enums";
import { SchoolRole, SystemRole } from "@/lib/generated/prisma/enums";

/** Enough for any realistic backlog; the panel says so if it is reached. */
export const OPEN_LINK_LIMIT = 200;

export type OpenAccountLinkRow = {
  id: string;
  userId: string;
  userName: string;
  /** Username if chosen, and where links go: see `accountSummary`. */
  account: string;
  /** "System Monitor", or each school with the role held there. */
  access: string[];
  purpose: AccountLinkPurpose;
  issuedByName: string;
  createdAt: Date;
  expiresAt: Date;
  expired: boolean;
  /**
   * The link to copy, unlocked with SETUP_LINK_KEY. Null once expired (it no
   * longer works), or when it cannot be read: issued without the key, or the
   * key has changed since. A new link is the answer either way.
   */
  url: string | null;
  /** Whether the account has an email or a phone to send the link to. */
  canSend: boolean;
  /** The link's most recent email or SMS, if any. */
  lastSent: {
    via: "email" | "sms";
    /** SMS adds DELIVERED once the provider confirms it. */
    status: "PENDING" | "SENT" | "DELIVERED" | "FAILED";
    to: string;
    at: Date;
    failureReason: string | null;
  } | null;
};

/**
 * Every link not yet used or replaced, on active accounts, soonest to expire
 * first. Unscoped by design: only `/system`, behind `requireSystemMonitor`,
 * calls it — monitors alone see links after they are issued (2026-10-20).
 */
type SentRow = {
  status: "PENDING" | "SENT" | "DELIVERED" | "FAILED";
  createdAt: Date;
  sentAt: Date | null;
  failureReason: string | null;
};

/** Whichever of the link's last email and last SMS is the more recent. */
function latestSend(
  email: (SentRow & { toEmail: string }) | undefined,
  sms: (SentRow & { toPhone: string }) | undefined,
): OpenAccountLinkRow["lastSent"] {
  const pick =
    email && (!sms || email.createdAt >= sms.createdAt)
      ? { via: "email" as const, row: email, to: email.toEmail }
      : sms
        ? { via: "sms" as const, row: sms, to: sms.toPhone }
        : null;

  return pick
    ? {
        via: pick.via,
        status: pick.row.status,
        to: pick.to,
        at: pick.row.sentAt ?? pick.row.createdAt,
        failureReason: pick.row.failureReason,
      }
    : null;
}

export async function listOpenAccountLinks(
  now: Date = new Date(),
): Promise<{ rows: OpenAccountLinkRow[]; truncated: boolean }> {
  const links = await prisma.accountLink.findMany({
    where: { usedAt: null, revokedAt: null, user: { isActive: true } },
    orderBy: { expiresAt: "asc" },
    take: OPEN_LINK_LIMIT + 1,
    select: {
      id: true,
      purpose: true,
      createdAt: true,
      expiresAt: true,
      tokenEncrypted: true,
      issuedBy: { select: { name: true } },
      emails: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { status: true, toEmail: true, createdAt: true, sentAt: true, failureReason: true },
      },
      sms: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { status: true, toPhone: true, createdAt: true, sentAt: true, failureReason: true },
      },
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          username: true,
          phone: true,
          systemRole: true,
          memberships: {
            where: { isActive: true },
            select: { role: true, school: { select: { name: true } } },
            orderBy: { school: { name: "asc" } },
          },
        },
      },
    },
  });

  const rows = links.slice(0, OPEN_LINK_LIMIT).map((link) => {
    const expired = link.expiresAt <= now;
    const token = expired ? null : decryptToken(link.tokenEncrypted);

    return {
      id: link.id,
      userId: link.user.id,
      userName: link.user.name,
      account: accountSummary(link.user),
      access:
        link.user.systemRole === SystemRole.SYSTEM_MONITOR
          ? ["System Monitor"]
          : link.user.memberships.map(
              (membership) =>
                `${membership.school.name} · ${membership.role === SchoolRole.SCHOOL_ADMIN ? "Administrator" : "Staff"}`,
            ),
      purpose: link.purpose,
      issuedByName: link.issuedBy.name,
      createdAt: link.createdAt,
      expiresAt: link.expiresAt,
      expired,
      url: token ? accountLinkUrl(token) : null,
      canSend: link.user.email !== null || link.user.phone !== null,
      lastSent: latestSend(link.emails[0], link.sms[0]),
    };
  });

  return { rows, truncated: links.length > OPEN_LINK_LIMIT };
}
