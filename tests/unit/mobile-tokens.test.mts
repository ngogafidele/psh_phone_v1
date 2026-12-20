import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, test } from "node:test";

import { createRateLimiter } from "../../lib/mobile/rate-limit.ts";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  bearerToken,
  hashRefreshToken,
  newRefreshToken,
  signAccessToken,
  usableSecret,
  verifyAccessToken,
} from "../../lib/mobile/tokens.ts";

const SECRET = "a-test-secret-that-is-long-enough-to-use-0123456789";
const OTHER = "another-test-secret-that-is-long-enough-to-use-9876543";
const now = new Date("2026-12-20T08:00:00Z");

describe("phone access tokens", () => {
  test("a token signed now verifies, with its user and session", () => {
    const { token, expiresAt } = signAccessToken({ sub: "user1", sid: "sess1" }, SECRET, now);
    const claims = verifyAccessToken(token, SECRET, now);

    assert.equal(claims?.sub, "user1");
    assert.equal(claims?.sid, "sess1");
    assert.equal(expiresAt.getTime(), now.getTime() + ACCESS_TOKEN_TTL_SECONDS * 1000);
  });

  test("it is refused once it has expired, and at the exact second it expires", () => {
    const { token } = signAccessToken({ sub: "u", sid: "s" }, SECRET, now);
    const justBefore = new Date(now.getTime() + (ACCESS_TOKEN_TTL_SECONDS - 1) * 1000);
    const atExpiry = new Date(now.getTime() + ACCESS_TOKEN_TTL_SECONDS * 1000);

    assert.ok(verifyAccessToken(token, SECRET, justBefore));
    assert.equal(verifyAccessToken(token, SECRET, atExpiry), null);
  });

  test("a token signed with another secret is refused", () => {
    const { token } = signAccessToken({ sub: "u", sid: "s" }, OTHER, now);

    assert.equal(verifyAccessToken(token, SECRET, now), null);
  });

  test("changing the payload breaks the signature", () => {
    const { token } = signAccessToken({ sub: "u", sid: "s" }, SECRET, now);
    const [header, , signature] = token.split(".");
    const forged = Buffer.from(
      JSON.stringify({ sub: "admin", sid: "s", iat: 0, exp: 9_999_999_999, typ: "psh-mobile-access" }),
    ).toString("base64url");

    assert.equal(verifyAccessToken(`${header}.${forged}.${signature}`, SECRET, now), null);
  });

  test("a correctly signed JWT that is not ours (no type) is refused", () => {
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ sub: "u", sid: "s", iat: 0, exp: 9_999_999_999 })).toString("base64url");
    const signature = createHmac("sha256", SECRET).update(`${header}.${payload}`).digest("base64url");

    assert.equal(verifyAccessToken(`${header}.${payload}.${signature}`, SECRET, now), null);
  });

  test("the none algorithm is refused", () => {
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({ sub: "u", sid: "s", iat: 0, exp: 9_999_999_999, typ: "psh-mobile-access" }),
    ).toString("base64url");
    const signature = createHmac("sha256", SECRET).update(`${header}.${payload}`).digest("base64url");

    assert.equal(verifyAccessToken(`${header}.${payload}.${signature}`, SECRET, now), null);
  });

  test("garbage is refused without throwing", () => {
    for (const value of ["", "abc", "a.b", "a.b.c", "....", "x.y.z.w"]) {
      assert.equal(verifyAccessToken(value, SECRET, now), null);
    }
  });
});

describe("refresh tokens", () => {
  test("each one is new and long", () => {
    const a = newRefreshToken();
    const b = newRefreshToken();

    assert.notEqual(a, b);
    assert.ok(a.length >= 43);
  });

  test("the stored hash is stable and is not the token", () => {
    const token = newRefreshToken();

    assert.equal(hashRefreshToken(token), hashRefreshToken(token));
    assert.notEqual(hashRefreshToken(token), token);
    assert.match(hashRefreshToken(token), /^[0-9a-f]{64}$/);
  });
});

describe("secrets and headers", () => {
  test("a missing or short secret is not used", () => {
    assert.equal(usableSecret(undefined), null);
    assert.equal(usableSecret(""), null);
    assert.equal(usableSecret("short"), null);
    assert.equal(usableSecret(SECRET), SECRET);
  });

  test("only a Bearer header gives a token", () => {
    assert.equal(bearerToken("Bearer abc.def.ghi"), "abc.def.ghi");
    assert.equal(bearerToken("bearer abc"), "abc");
    assert.equal(bearerToken("Basic abc"), null);
    assert.equal(bearerToken("Bearer "), null);
    assert.equal(bearerToken("Bearer a b"), null);
    assert.equal(bearerToken(null), null);
  });
});

describe("sign-in rate limit", () => {
  test("allows the limit, refuses the next, and starts again after the window", () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 1000 });

    assert.equal(limiter.hit("k", 0), true);
    assert.equal(limiter.hit("k", 10), true);
    assert.equal(limiter.hit("k", 20), true);
    assert.equal(limiter.hit("k", 30), false);
    assert.equal(limiter.hit("other", 30), true);
    assert.equal(limiter.hit("k", 1000), true);
  });

  test("reset forgets a key", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });

    limiter.hit("k", 0);
    assert.equal(limiter.hit("k", 1), false);
    limiter.reset("k");
    assert.equal(limiter.hit("k", 2), true);
  });

  test("memory stays bounded", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });

    limiter.hit("a", 0);
    limiter.hit("b", 0);
    limiter.hit("c", 0);
    // "a" was dropped to make room, so it starts a fresh window.
    assert.equal(limiter.hit("a", 1), true);
  });
});
