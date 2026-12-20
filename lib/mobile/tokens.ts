// Relative imports only, and no "server-only": this pure module is also loaded
// by the unit tests under plain node, which has no "@/" path mapping.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Tokens for the phone app (/api/mobile/v1).
 *
 * The website keeps NextAuth's cookie. A phone instead holds two tokens:
 *
 *   - an ACCESS token: short-lived (30 minutes), sent on every request as
 *     `Authorization: Bearer …`. A JWT signed with HMAC-SHA256, carrying the
 *     user id and the phone session id only, never a role or a school: access
 *     is resolved from the database on every request (lib/authz.ts), exactly as
 *     for the website.
 *   - a REFRESH token: 32 random bytes, valid 30 days, replaced on every use.
 *     The server keeps only its SHA-256 hash (MobileSession.refreshTokenHash),
 *     so a copy of the database cannot be used to sign in.
 *
 * Node's own crypto, no new package.
 */

export const ACCESS_TOKEN_TTL_SECONDS = 30 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

/** Marks the token as ours, so a JWT made for anything else is refused. */
const TOKEN_TYPE = "psh-mobile-access";

/** A secret shorter than this is refused rather than used. */
export const MIN_SECRET_BYTES = 32;

export type AccessClaims = {
  /** User id. */
  sub: string;
  /** MobileSession id. */
  sid: string;
  /** Issued at, seconds since the epoch. */
  iat: number;
  /** Expires at, seconds since the epoch. */
  exp: number;
  typ: typeof TOKEN_TYPE;
};

function base64url(input: Buffer | string) {
  return Buffer.from(input).toString("base64url");
}

function sign(data: string, secret: string) {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

/** The secret, or null when it is missing or too short to trust. */
export function usableSecret(secret: string | undefined | null): string | null {
  if (!secret) {
    return null;
  }

  return Buffer.byteLength(secret, "utf8") >= MIN_SECRET_BYTES ? secret : null;
}

export function signAccessToken(
  claims: { sub: string; sid: string },
  secret: string,
  now: Date = new Date(),
): { token: string; expiresAt: Date } {
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + ACCESS_TOKEN_TTL_SECONDS;
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({ sub: claims.sub, sid: claims.sid, iat, exp, typ: TOKEN_TYPE } satisfies AccessClaims),
  );
  const unsigned = `${header}.${payload}`;

  return { token: `${unsigned}.${sign(unsigned, secret)}`, expiresAt: new Date(exp * 1000) };
}

/**
 * The token's claims when its signature, type and expiry all hold; otherwise
 * null, with no reason given (a caller only ever answers "sign in again").
 */
export function verifyAccessToken(
  token: string,
  secret: string,
  now: Date = new Date(),
): AccessClaims | null {
  const parts = token.split(".");

  if (parts.length !== 3) {
    return null;
  }

  const [header, payload, signature] = parts as [string, string, string];
  const expected = Buffer.from(sign(`${header}.${payload}`, secret));
  const given = Buffer.from(signature);

  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return null;
  }

  let parsedHeader: unknown;
  let claims: Partial<AccessClaims>;

  try {
    parsedHeader = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  // Only the algorithm this module signs with is ever accepted.
  if (
    typeof parsedHeader !== "object" ||
    parsedHeader === null ||
    (parsedHeader as { alg?: unknown }).alg !== "HS256"
  ) {
    return null;
  }

  if (
    claims.typ !== TOKEN_TYPE ||
    typeof claims.sub !== "string" ||
    typeof claims.sid !== "string" ||
    typeof claims.exp !== "number" ||
    typeof claims.iat !== "number"
  ) {
    return null;
  }

  if (claims.exp <= Math.floor(now.getTime() / 1000)) {
    return null;
  }

  return claims as AccessClaims;
}

/** A new refresh token, to hand to the phone once and never store as is. */
export function newRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

/** What the database keeps in place of a refresh token. */
export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** The token from an `Authorization: Bearer …` header, or null. */
export function bearerToken(header: string | null | undefined): string | null {
  if (!header) {
    return null;
  }

  const match = /^Bearer\s+([A-Za-z0-9._~+/=-]+)$/i.exec(header.trim());

  return match ? match[1]! : null;
}
