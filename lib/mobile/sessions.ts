import "server-only";

import { prisma } from "@/lib/db";
import type { MobileSession } from "@/lib/generated/prisma/client";
import {
  hashRefreshToken,
  newRefreshToken,
  REFRESH_TOKEN_TTL_SECONDS,
  signAccessToken,
} from "@/lib/mobile/tokens";

/**
 * Phone sessions (MobileSession rows): sign-in, refresh with rotation, sign-out.
 * See lib/mobile/tokens.ts for the tokens themselves.
 */

export type DeviceInfo = {
  deviceName?: string | null;
  platform?: "android" | "ios" | null;
  appVersion?: string | null;
};

export type TokenPair = {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

/** `lastUsedAt` is written at most this often, not on every request. */
const TOUCH_EVERY_MS = 5 * 60 * 1000;

function refreshExpiry(now: Date) {
  return new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000);
}

function tokensFor(session: Pick<MobileSession, "id" | "userId" | "expiresAt">, refreshToken: string, secret: string, now: Date): TokenPair {
  const access = signAccessToken({ sub: session.userId, sid: session.id }, secret, now);

  return {
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt.toISOString(),
    refreshToken,
    refreshTokenExpiresAt: session.expiresAt.toISOString(),
  };
}

/** Opens a session for a user who has just proved their password. */
export async function openMobileSession(
  userId: string,
  device: DeviceInfo,
  secret: string,
  now: Date = new Date(),
): Promise<TokenPair> {
  const refreshToken = newRefreshToken();

  const session = await prisma.mobileSession.create({
    data: {
      userId,
      refreshTokenHash: hashRefreshToken(refreshToken),
      deviceName: device.deviceName?.slice(0, 80) || null,
      platform: device.platform ?? null,
      appVersion: device.appVersion?.slice(0, 20) || null,
      expiresAt: refreshExpiry(now),
    },
    select: { id: true, userId: true, expiresAt: true },
  });

  return tokensFor(session, refreshToken, secret, now);
}

export type RefreshOutcome =
  | { ok: true; tokens: TokenPair }
  | { ok: false; reason: "unknown" | "reused" | "ended" };

/**
 * Swaps a refresh token for a new pair. The old token stops working at once.
 *
 * A token that was already swapped (its hash is the session's
 * `previousTokenHash`) means two parties hold it, one of them not the phone:
 * the session is ended, and the phone must sign in again.
 */
export async function refreshMobileSession(
  refreshToken: string,
  secret: string,
  now: Date = new Date(),
): Promise<RefreshOutcome> {
  const hash = hashRefreshToken(refreshToken);

  const session = await prisma.mobileSession.findUnique({
    where: { refreshTokenHash: hash },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
      revokedAt: true,
      user: { select: { isActive: true, mustChangePassword: true } },
    },
  });

  if (!session) {
    const replayed = await prisma.mobileSession.findUnique({
      where: { previousTokenHash: hash },
      select: { id: true, revokedAt: true },
    });

    if (replayed && !replayed.revokedAt) {
      await revokeMobileSession(replayed.id, "refresh_reuse", now);
    }

    return { ok: false, reason: replayed ? "reused" : "unknown" };
  }

  if (session.revokedAt || session.expiresAt <= now) {
    return { ok: false, reason: "ended" };
  }

  if (!session.user.isActive || session.user.mustChangePassword) {
    await revokeMobileSession(session.id, "account", now);
    return { ok: false, reason: "ended" };
  }

  const next = newRefreshToken();
  const expiresAt = refreshExpiry(now);

  // Conditional on the token still being current, so two refreshes racing with
  // the same token cannot both succeed.
  const { count } = await prisma.mobileSession.updateMany({
    where: { id: session.id, refreshTokenHash: hash, revokedAt: null },
    data: {
      refreshTokenHash: hashRefreshToken(next),
      previousTokenHash: hash,
      expiresAt,
      lastUsedAt: now,
    },
  });

  if (count === 0) {
    return { ok: false, reason: "ended" };
  }

  return { ok: true, tokens: tokensFor({ id: session.id, userId: session.userId, expiresAt }, next, secret, now) };
}

/**
 * The session named by an access token, if it is still open. Checked on every
 * API call, so a phone that was signed out stops working at its next request,
 * not when its access token runs out.
 */
export async function findOpenMobileSession(
  sessionId: string,
  userId: string,
  now: Date = new Date(),
) {
  const session = await prisma.mobileSession.findFirst({
    where: { id: sessionId, userId, revokedAt: null, expiresAt: { gt: now } },
    select: { id: true, userId: true, lastUsedAt: true },
  });

  if (session && now.getTime() - session.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    await prisma.mobileSession.update({
      where: { id: session.id },
      data: { lastUsedAt: now },
    });
  }

  return session;
}

export async function revokeMobileSession(
  sessionId: string,
  reason: "signed_out" | "refresh_reuse" | "account" | "admin",
  now: Date = new Date(),
) {
  await prisma.mobileSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: now, revokedReason: reason },
  });
}
