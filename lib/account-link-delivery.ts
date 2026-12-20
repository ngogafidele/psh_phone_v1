import type { IssuedAccountLink } from "@/lib/account-links";
import { getSwitchedOffFeatures } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { getEmailProvider } from "@/lib/email";
import { emailAccountLink } from "@/lib/email/account-link-email";
import { recordAndSendSms } from "@/lib/messaging/send";
import { composeAccountLinkSms } from "@/lib/messaging/templates";

/**
 * Sends a just-issued link to its holder, after the transaction that issued it
 * has committed (decisions, 2026-10-20):
 *
 * - an account with an email gets an email (stage 3);
 * - otherwise one with a phone gets an SMS (stage 4), an ordinary SmsMessage
 *   paid from the wallet of the school it was issued in, under the wallet's
 *   lock — so an empty wallet, or Messaging switched off for that school,
 *   means no SMS;
 * - otherwise nothing is sent.
 *
 * Whatever happens, the caller still shows the link to copy, and nothing is
 * undone. Never throws.
 */

export type LinkDelivery =
  | { via: "email" | "sms"; status: "sent"; to: string }
  | { via: "email" | "sms"; status: "failed"; to: string; reason: string }
  /** Nothing was attempted, and why. */
  | { via: "none"; reason: string };

export async function deliverAccountLink(
  link: IssuedAccountLink,
  requestedById: string,
  /**
   * The school whose wallet pays for an SMS: the one the link was issued in.
   * Omitted where the action has no school (System links); the account's
   * oldest active membership is used then.
   */
  schoolId?: string | null,
): Promise<LinkDelivery> {
  const email = await emailAccountLink(prisma, getEmailProvider(), {
    accountLinkId: link.id,
    url: link.url,
    requestedById,
  });

  if (email.status !== "no-email") {
    return email.status === "sent"
      ? { via: "email", status: "sent", to: email.to }
      : { via: "email", status: "failed", to: email.to, reason: email.reason };
  }

  try {
    return await textAccountLink(link, requestedById, schoolId ?? null);
  } catch (error) {
    console.error("account link sms:", error);
    return { via: "none", reason: "The SMS could not be sent just now." };
  }
}

async function textAccountLink(
  link: IssuedAccountLink,
  requestedById: string,
  schoolId: string | null,
): Promise<LinkDelivery> {
  const account = await prisma.accountLink.findUnique({
    where: { id: link.id },
    select: {
      purpose: true,
      user: {
        select: {
          phone: true,
          memberships: {
            where: { isActive: true },
            orderBy: { createdAt: "asc" },
            take: 1,
            select: { schoolId: true },
          },
        },
      },
    },
  });

  if (!account?.user.phone) {
    return { via: "none", reason: "This account has no email or mobile number." };
  }

  const payer = schoolId ?? account.user.memberships[0]?.schoolId ?? null;

  if (!payer) {
    return {
      via: "none",
      reason: "This account belongs to no school, so there is no SMS wallet to text it from.",
    };
  }

  if ((await getSwitchedOffFeatures(payer)).includes("messaging")) {
    return { via: "none", reason: "Messaging is switched off for this school, so no SMS was sent." };
  }

  const sms = composeAccountLinkSms({
    purpose: account.purpose,
    url: link.url,
    expiresAt: link.expiresAt,
  });
  const sent = await recordAndSendSms({
    schoolId: payer,
    studentId: null,
    subject: { accountLinkId: link.id },
    rawPhone: account.user.phone,
    body: sms.body,
    storedBody: sms.storedBody,
    requestedById,
  });

  return sent.ok
    ? { via: "sms", status: "sent", to: sent.to }
    : { via: "sms", status: "failed", to: account.user.phone, reason: sent.error };
}
