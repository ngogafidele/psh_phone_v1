// Relative imports, and the Prisma client passed in, so
// prisma/verify-account-links.mts can run this exact code under plain node
// (the broadcast.ts pattern).
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

import { TRANSACTION_OPTIONS } from "./constants.ts";
import type { Prisma, PrismaClient } from "./generated/prisma/client.ts";
import type { AccountLinkPurpose } from "./generated/prisma/enums.ts";

/**
 * One-time links that set an account's password, in place of temporary
 * passwords: a new account gets a SETUP link, a reset a RESET link.
 *
 * Whoever holds an open link can take the account, so the link is treated as a
 * password: only its SHA-256 is stored to check it, plus an AES-256-GCM copy
 * under SETUP_LINK_KEY so a System Monitor can view it until it is used (a
 * decision, 2026-10-20). Both are on `AccountLink`; see its comment in
 * schema.prisma for the constraints that back this up.
 */

/** How long a link stays usable after it is issued. */
export const ACCOUNT_LINK_LIFETIME_MS = 72 * 60 * 60 * 1000;

/** Where a link lands. Outside the sign-in gate, under app/(auth). */
export const ACCOUNT_LINK_PATH = "/set-password";

/** 32 random bytes as base64url: always 43 characters of this alphabet. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type IssuedAccountLink = { id: string; url: string; expiresAt: Date };

export type OpenAccountLink = {
  purpose: AccountLinkPurpose;
  userName: string;
  /**
   * What they already sign in with, shown so they know: a username, or the
   * account's email. Null when they choose one now.
   */
  signInName: string | null;
  /** The page asks for a username or an email; see `choosesSignInName`. */
  choosesSignInName: boolean;
  expiresAt: Date;
};

export type RedeemAccountLinkResult =
  | { ok: true; signInName: string }
  | {
      ok: false;
      reason: "invalid" | "sign-in-name-required" | "username-taken" | "email-taken";
    };

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * The address a link opens. Built from NEXTAUTH_URL, never from a request's
 * Host header, which a sender controls.
 */
export function accountLinkUrl(token: string) {
  const base = process.env.NEXTAUTH_URL;

  if (!base) {
    throw new Error("NEXTAUTH_URL is not set, so account links cannot be built.");
  }

  return new URL(`${ACCOUNT_LINK_PATH}/${token}`, base).toString();
}

function encryptionKey(): Buffer | null {
  const value = process.env.SETUP_LINK_KEY;

  if (!value) {
    return null;
  }

  const key = Buffer.from(value, "base64");
  return key.length === 32 ? key : null;
}

/** `v1.<iv>.<auth tag>.<ciphertext>`, each base64url. Null without a valid key. */
export function encryptToken(token: string): string | null {
  const key = encryptionKey();

  if (!key) {
    console.error("SETUP_LINK_KEY is missing or not 32 bytes: the link is issued but cannot be viewed later.");
    return null;
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);

  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

/**
 * The link back from its stored copy, or null when it cannot be read: no copy,
 * a missing or changed key, or a tampered value (GCM refuses it).
 */
export function decryptToken(stored: string | null): string | null {
  const key = encryptionKey();
  const parts = stored?.split(".");

  if (!key || !parts || parts.length !== 4 || parts[0] !== "v1") {
    return null;
  }

  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(parts[1], "base64url"));
    decipher.setAuthTag(Buffer.from(parts[2], "base64url"));

    return Buffer.concat([
      decipher.update(Buffer.from(parts[3], "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

function isUniqueViolation(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

type IssueInput = {
  userId: string;
  purpose: AccountLinkPurpose;
  issuedById: string;
  now?: Date;
};

/**
 * Issues a link inside a transaction the caller holds, revoking any open one
 * first. Creating an account uses this, so an account never exists without its
 * link. The caller decides whether the issuer may do this.
 */
export async function issueAccountLinkIn(
  tx: Prisma.TransactionClient,
  input: IssueInput,
): Promise<IssuedAccountLink> {
  const now = input.now ?? new Date();
  const expiresAt = new Date(now.getTime() + ACCOUNT_LINK_LIFETIME_MS);
  const token = randomBytes(32).toString("base64url");

  await tx.accountLink.updateMany({
    where: { userId: input.userId, usedAt: null, revokedAt: null },
    data: { revokedAt: now, tokenEncrypted: null },
  });
  const created = await tx.accountLink.create({
    data: {
      userId: input.userId,
      purpose: input.purpose,
      tokenHash: hashToken(token),
      tokenEncrypted: encryptToken(token),
      expiresAt,
      issuedById: input.issuedById,
      createdAt: now,
    },
    select: { id: true },
  });

  return { id: created.id, url: accountLinkUrl(token), expiresAt };
}

/**
 * Issues a new link for an existing account, in a transaction of its own.
 *
 * Two issues for one account at the same moment both revoke and both insert;
 * the one-open-link index refuses the second insert, which then retries once,
 * revoking the first. Either way exactly one link is left open.
 */
export async function issueAccountLink(
  db: PrismaClient,
  input: IssueInput,
): Promise<IssuedAccountLink> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.$transaction(
        (tx) => issueAccountLinkIn(tx, input),
        TRANSACTION_OPTIONS,
      );
    } catch (error) {
      if (attempt >= 2 || !isUniqueViolation(error)) {
        throw error;
      }
    }
  }
}

export type PasswordResetLinkResult =
  | { ok: true; link: IssuedAccountLink }
  | { ok: false; error: string };

/**
 * A password reset: the current password stops working at once, the account
 * goes back behind the temporary-password gate, and a RESET link is issued,
 * all in one transaction. `unusablePasswordHash` is a hash of a value nobody
 * holds (lib/passwords.ts), hashed by the caller outside the transaction.
 *
 * Conditional on the account still being active, so a deactivation that lands
 * between the caller's check and this write is not undone.
 */
export async function issuePasswordResetLink(
  db: PrismaClient,
  input: { userId: string; issuedById: string; unusablePasswordHash: string },
): Promise<PasswordResetLinkResult> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.$transaction(async (tx) => {
        const { count } = await tx.user.updateMany({
          where: { id: input.userId, isActive: true },
          data: { passwordHash: input.unusablePasswordHash, mustChangePassword: true },
        });

        if (count === 0) {
          return {
            ok: false,
            error: "That account is deactivated or no longer exists.",
          } as const;
        }

        const link = await issueAccountLinkIn(tx, {
          userId: input.userId,
          purpose: "RESET",
          issuedById: input.issuedById,
        });

        return { ok: true, link } as const;
      }, TRANSACTION_OPTIONS);
    } catch (error) {
      if (attempt >= 2 || !isUniqueViolation(error)) {
        throw error;
      }
    }
  }
}

/**
 * What the link page shows before anything is submitted. Opening a link never
 * uses it: mail scanners and chat previews open links on their own.
 *
 * Null for a malformed, unknown, used, revoked or expired link, or a
 * deactivated account — all alike, so a page reveals nothing about which.
 */
export async function findOpenAccountLink(
  db: PrismaClient,
  token: string,
  now: Date = new Date(),
): Promise<OpenAccountLink | null> {
  if (!TOKEN_PATTERN.test(token)) {
    return null;
  }

  const link = await db.accountLink.findFirst({
    where: {
      tokenHash: hashToken(token),
      usedAt: null,
      revokedAt: null,
      expiresAt: { gt: now },
      user: { isActive: true },
    },
    select: { purpose: true, expiresAt: true, user: { select: accountForLink } },
  });

  if (!link) {
    return null;
  }

  const chooses = choosesSignInName(link.user);

  return {
    purpose: link.purpose,
    userName: link.user.name,
    signInName: chooses ? null : (link.user.username ?? link.user.email),
    choosesSignInName: chooses,
    expiresAt: link.expiresAt,
  };
}

const accountForLink = { name: true, email: true, username: true } as const;

/**
 * Whether the holder must choose what they sign in with: only an account with
 * neither a username nor an email (2026-10-22). An account with an email signs
 * in with it, so its holder only sets a password.
 */
function choosesSignInName(user: { username: string | null; email: string | null }) {
  return user.username === null && user.email === null;
}

class AccountInactive extends Error {}

/**
 * Uses a link: sets the password (already hashed by the caller), the username
 * or email when the account has neither, and clears the temporary-password
 * gate, in one transaction.
 *
 * Marking the link used is conditional on it still being open, so two
 * submissions of one link cannot both succeed; and the account must still be
 * active, or nothing is written. Its readable copy is erased as it is used. A
 * username or email someone else holds rolls the whole thing back, link
 * included, so the holder can try another.
 */
export async function redeemAccountLink(
  db: PrismaClient,
  input: { token: string; passwordHash: string; signInName?: string; now?: Date },
): Promise<RedeemAccountLinkResult> {
  if (!TOKEN_PATTERN.test(input.token)) {
    return { ok: false, reason: "invalid" };
  }

  const now = input.now ?? new Date();
  const tokenHash = hashToken(input.token);

  try {
    return await db.$transaction(async (tx) => {
      const link = await tx.accountLink.findUnique({
        where: { tokenHash },
        select: { id: true, userId: true, purpose: true, user: { select: accountForLink } },
      });

      if (!link) {
        return { ok: false, reason: "invalid" } as const;
      }

      const chooses = choosesSignInName(link.user);

      if (chooses && !input.signInName) {
        return { ok: false, reason: "sign-in-name-required" } as const;
      }

      // No username can contain "@" (CHECK User_username_check).
      const chosen = !chooses
        ? {}
        : input.signInName!.includes("@")
          ? { email: input.signInName }
          : { username: input.signInName };

      const { count } = await tx.accountLink.updateMany({
        where: { id: link.id, usedAt: null, revokedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now, tokenEncrypted: null },
      });

      if (count === 0) {
        return { ok: false, reason: "invalid" } as const;
      }

      const updated = await tx.user.updateMany({
        // Both still null when choosing, so a username or email set in the
        // meantime is never overwritten.
        where: {
          id: link.userId,
          isActive: true,
          ...(chooses ? { username: null, email: null } : {}),
        },
        data: {
          passwordHash: input.passwordHash,
          mustChangePassword: false,
          ...chosen,
        },
      });

      if (updated.count === 0) {
        // Roll back the link's use too: a reactivated account can still use it.
        throw new AccountInactive();
      }

      return {
        ok: true,
        signInName: (chooses ? input.signInName : link.user.username ?? link.user.email) ?? "",
      } as const;
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    if (error instanceof AccountInactive) {
      return { ok: false, reason: "invalid" };
    }

    // The only unique indexes this transaction can break are the username's
    // and the email's, and only one of them is written.
    if (isUniqueViolation(error)) {
      return {
        ok: false,
        reason: input.signInName?.includes("@") ? "email-taken" : "username-taken",
      };
    }

    throw error;
  }
}
