"use server";

import { revalidatePath } from "next/cache";

import { getSystemMonitor } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { AccountLinkPurpose, SchoolRole, SystemRole } from "@/lib/generated/prisma/enums";
import { issueResetLink, type ResetPasswordResult } from "@/lib/password-reset";
import { unusablePasswordHash } from "@/lib/passwords";
import { deliverAccountLink, type LinkDelivery } from "@/lib/account-link-delivery";
import {
  accountLinkUrl,
  decryptToken,
  issueAccountLink,
  issueAccountLinkIn,
  type IssuedAccountLink,
} from "@/lib/account-links";
import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { addMonitorSchema } from "@/lib/schemas/school";

/**
 * Resets a school administrator's password and issues them a RESET link.
 *
 * This is how a monitor gets an administrator back in, when a chosen password
 * is forgotten. The old password stops working at once; none is stored
 * readably. (A setup link that was never used gets a new one from the
 * System links panel instead.)
 *
 * Bound to the user id on the server page that lists administrators; the id is
 * still re-checked here, since an action is a public endpoint. Only school
 * administrators qualify — never another System Monitor, nor the caller.
 */
export async function resetAdminPasswordAction(
  schoolId: string,
  userId: string,
): Promise<ResetPasswordResult> {
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return { ok: false, error: "Only a System Monitor can reset this password." };
  }

  const target = await prisma.user.findFirst({
    where: {
      id: userId,
      systemRole: SystemRole.USER,
      // Of this school: its wallet pays if the link goes by SMS.
      memberships: { some: { role: SchoolRole.SCHOOL_ADMIN, schoolId } },
    },
    select: { id: true },
  });

  if (!target || target.id === monitor.id) {
    return { ok: false, error: "That administrator could not be found." };
  }

  const result = await issueResetLink(target.id, monitor.id, schoolId);

  revalidatePath("/system");

  return result;
}

// ---------------------------------------------------------------------------
// System Monitors managing System Monitors
// ---------------------------------------------------------------------------

export type AddMonitorResult =
  | {
      ok: true;
      name: string;
      email: string;
      /** A new account's setup link; null when an existing one was promoted. */
      setupLink: IssuedAccountLink | null;
      /** How the setup link went out; null when an account was promoted. */
      delivery: LinkDelivery | null;
      /** Schools the promoted account was a member of; those memberships ended. */
      endedMemberships: string[];
    }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

class LastSchoolAdministratorError extends Error {
  constructor(readonly schools: string[]) {
    super("last administrator");
  }
}

/**
 * Makes someone a System Monitor.
 *
 * A new email gets a new account and a setup link. An
 * existing account is promoted: it keeps its password and name, and its school
 * memberships end, because a monitor reaches every school without one. That
 * is refused when it would leave a school with no active administrator — the
 * same rule as changing a staff login's role, under the same School row lock.
 * A deactivated account is not promoted.
 */
export async function addMonitorAction(formData: FormData): Promise<AddMonitorResult> {
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return { ok: false, error: "Only a System Monitor can add System Monitors." };
  }

  const parsed = addMonitorSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const { email, name } = parsed.data;

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, systemRole: true, isActive: true },
  });

  if (!existing) {
    if (!name) {
      return {
        ok: false,
        error: "Check the highlighted fields.",
        fieldErrors: { name: ["Enter their name: this email has no account yet."] },
      };
    }

    const passwordHash = await unusablePasswordHash();
    let setupLink: IssuedAccountLink;

    try {
      setupLink = await prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email,
            name,
            passwordHash,
            systemRole: SystemRole.SYSTEM_MONITOR,
            mustChangePassword: true,
          },
          select: { id: true },
        });

        return issueAccountLinkIn(tx, {
          userId: created.id,
          purpose: AccountLinkPurpose.SETUP,
          issuedById: monitor.id,
        });
      }, TRANSACTION_OPTIONS);
    } catch (error) {
      // Someone created this email in the meantime.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return { ok: false, error: "That email was just registered by someone else. Try again." };
      }
      throw error;
    }

    revalidatePath("/system");

    const delivery = await deliverAccountLink(setupLink, monitor.id, null);

    return { ok: true, name, email, setupLink, delivery, endedMemberships: [] };
  }

  if (existing.systemRole === SystemRole.SYSTEM_MONITOR) {
    return { ok: false, error: `${existing.name} is already a System Monitor.` };
  }

  if (!existing.isActive) {
    return {
      ok: false,
      error: `The account for ${email} is deactivated, so it cannot be made a System Monitor.`,
    };
  }

  const outcome = await prisma
    .$transaction(async (tx) => {
      const memberships = await tx.schoolMembership.findMany({
        where: { userId: existing.id, isActive: true },
        select: { id: true, role: true, school: { select: { id: true, name: true } } },
        orderBy: { schoolId: "asc" },
      });

      const adminOf = memberships.filter((m) => m.role === SchoolRole.SCHOOL_ADMIN);

      // One change to a school's administrators at a time, in a fixed order
      // so two promotions cannot deadlock.
      for (const membership of adminOf) {
        await tx.$queryRaw`SELECT id FROM "School" WHERE id = ${membership.school.id} FOR UPDATE`;
      }

      const stranded: string[] = [];

      for (const membership of adminOf) {
        const others = await tx.schoolMembership.count({
          where: {
            schoolId: membership.school.id,
            role: SchoolRole.SCHOOL_ADMIN,
            isActive: true,
            userId: { not: existing.id },
            user: { isActive: true },
          },
        });

        if (others === 0) stranded.push(membership.school.name);
      }

      if (stranded.length > 0) {
        throw new LastSchoolAdministratorError(stranded);
      }

      await tx.schoolMembership.updateMany({
        where: { userId: existing.id, isActive: true },
        data: { isActive: false },
      });

      await tx.user.update({
        where: { id: existing.id },
        data: { systemRole: SystemRole.SYSTEM_MONITOR },
      });

      return memberships.map((m) => m.school.name);
    }, TRANSACTION_OPTIONS)
    .catch((error: unknown) => {
      if (error instanceof LastSchoolAdministratorError) {
        return error;
      }
      throw error;
    });

  if (outcome instanceof LastSchoolAdministratorError) {
    return {
      ok: false,
      error: `${existing.name} is the only active administrator of ${outcome.schools.join(", ")}. Make someone else an administrator there first.`,
    };
  }

  revalidatePath("/system");

  return { ok: true, name: existing.name, email, setupLink: null, delivery: null, endedMemberships: outcome };
}

export type SetMonitorActiveResult = { ok: true } | { ok: false; error: string };

/**
 * Switches another System Monitor's access off or back on. Off takes effect at
 * once: every request re-reads the account.
 *
 * Nobody switches themselves. Deactivations lock every monitor row, so two
 * monitors switching each other off at the same moment run one after the
 * other — and the second finds its caller already off and is refused. With
 * the caller still active, at least one monitor always remains.
 */
export async function setMonitorActiveAction(
  userId: string,
  active: boolean,
): Promise<SetMonitorActiveResult> {
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return { ok: false, error: "Only a System Monitor can do this." };
  }

  if (userId === monitor.id) {
    return { ok: false, error: "You cannot switch off your own access." };
  }

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE "systemRole" = 'SYSTEM_MONITOR' ORDER BY id FOR UPDATE`;

    const [caller, target] = await Promise.all([
      tx.user.findUnique({ where: { id: monitor.id }, select: { isActive: true } }),
      tx.user.findFirst({
        where: { id: userId, systemRole: SystemRole.SYSTEM_MONITOR },
        select: { id: true },
      }),
    ]);

    if (!caller?.isActive) {
      return { ok: false as const, error: "Your own access was switched off." };
    }

    if (!target) {
      return { ok: false as const, error: "That System Monitor could not be found." };
    }

    await tx.user.update({ where: { id: target.id }, data: { isActive: active } });

    return { ok: true as const };
  }, TRANSACTION_OPTIONS);

  revalidatePath("/system");

  return result;
}

/**
 * Resets another System Monitor's password and issues them a RESET link — as
 * for school administrators. Never one's own: that is what Change password is for.
 */
export async function resetMonitorPasswordAction(userId: string): Promise<ResetPasswordResult> {
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return { ok: false, error: "Only a System Monitor can reset this password." };
  }

  const target = await prisma.user.findFirst({
    where: { id: userId, systemRole: SystemRole.SYSTEM_MONITOR },
    select: { id: true },
  });

  if (!target || target.id === monitor.id) {
    return { ok: false, error: "That System Monitor could not be found." };
  }

  // A monitor has no school; their link always goes by email.
  const result = await issueResetLink(target.id, monitor.id, null);

  revalidatePath("/system");

  return result;
}

// ---------------------------------------------------------------------------
// Account links
// ---------------------------------------------------------------------------

export type NewAccountLinkResult =
  | { ok: true; name: string; link: IssuedAccountLink; delivery: LinkDelivery }
  | { ok: false; error: string };

/**
 * Issues a fresh link in place of an open one — expired, lost, or never
 * readable — from System links. Only for an account that has an open link,
 * which is one whose holder has not yet set their password (a new account, or
 * a reset not completed); anything else is a reset. Keeps the open link's
 * purpose, and revokes it. Never one's own.
 */
export async function newAccountLinkAction(userId: string): Promise<NewAccountLinkResult> {
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return { ok: false, error: "Only a System Monitor can issue account links." };
  }

  const open = await prisma.accountLink.findFirst({
    where: { userId, usedAt: null, revokedAt: null, user: { isActive: true } },
    select: { purpose: true, user: { select: { id: true, name: true } } },
  });

  if (!open || open.user.id === monitor.id) {
    return { ok: false, error: "That account has no link waiting to be used." };
  }

  const link = await issueAccountLink(prisma, {
    userId: open.user.id,
    purpose: open.purpose,
    issuedById: monitor.id,
  });

  revalidatePath("/system");

  return {
    ok: true,
    name: open.user.name,
    link,
    delivery: await deliverAccountLink(link, monitor.id),
  };
}

export type DeleteAccountLinkResult = { ok: true; name: string } | { ok: false; error: string };

/**
 * Deletes a link that has not been used (2026-10-22): it is revoked, so it
 * stops working at once and leaves System links, and its readable copy is
 * erased (CHECK AccountLink_spent_copy_check). The row stays as the record of
 * who issued it. The account is untouched; a reset issues it a new link. An
 * expired link can be deleted too. Never one's own.
 */
export async function deleteAccountLinkAction(linkId: string): Promise<DeleteAccountLinkResult> {
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return { ok: false, error: "Only a System Monitor can delete account links." };
  }

  const link = await prisma.accountLink.findFirst({
    where: { id: linkId, usedAt: null, revokedAt: null, userId: { not: monitor.id } },
    select: { id: true, user: { select: { name: true } } },
  });

  if (!link) {
    return { ok: false, error: "That link has already been used, replaced or deleted." };
  }

  // Conditional on still being open, so a link used a moment ago is not touched.
  const { count } = await prisma.accountLink.updateMany({
    where: { id: link.id, usedAt: null, revokedAt: null },
    data: { revokedAt: new Date(), tokenEncrypted: null },
  });

  if (count === 0) {
    return { ok: false, error: "That link has already been used, replaced or deleted." };
  }

  revalidatePath("/system");

  return { ok: true, name: link.user.name };
}

export type SendLinkAgainResult =
  | { ok: true; name: string; delivery: LinkDelivery }
  | { ok: false; error: string };

/**
 * Sends an account's open link again, unchanged — by email, or by SMS when
 * the account has only a phone: after a typo was fixed, the first email went
 * to spam, or the school's wallet was empty when the link was issued and has
 * since been filled (decisions, 2026-10-20). Only a link that still works: an
 * expired one needs New link instead. The link is read back from its
 * encrypted copy, as System links shows it. Never one's own.
 */
export async function sendAccountLinkAgainAction(userId: string): Promise<SendLinkAgainResult> {
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return { ok: false, error: "Only a System Monitor can send account links." };
  }

  const open = await prisma.accountLink.findFirst({
    where: {
      userId,
      usedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
      user: { isActive: true },
    },
    select: {
      id: true,
      expiresAt: true,
      tokenEncrypted: true,
      issuedById: true,
      user: { select: { id: true, name: true, email: true, phone: true } },
    },
  });

  if (!open || open.user.id === monitor.id) {
    return { ok: false, error: "That account has no working link to send. Issue a new link instead." };
  }

  if (!open.user.email && !open.user.phone) {
    return { ok: false, error: `${open.user.name} has no email or mobile number on their account.` };
  }

  const token = decryptToken(open.tokenEncrypted);

  if (!token) {
    return { ok: false, error: "This link can no longer be read. Issue a new link instead." };
  }

  // The same link sent again: recorded under whoever issued it, as its first
  // email or SMS was (2026-11-03, decided with the user), not this monitor.
  const delivery = await deliverAccountLink(
    { id: open.id, url: accountLinkUrl(token), expiresAt: open.expiresAt },
    open.issuedById,
  );

  revalidatePath("/system");

  return { ok: true, name: open.user.name, delivery };
}
