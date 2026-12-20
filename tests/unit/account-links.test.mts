import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";

import {
  ACCOUNT_LINK_PATH,
  accountLinkUrl,
  decryptToken,
  encryptToken,
  hashToken,
} from "../../lib/account-links.ts";
import { accountSummary, signInNameOf } from "../../lib/account-names.ts";
import { composeAccountLinkSms, smsSegments } from "../../lib/messaging/templates.ts";
import { setPasswordSchema } from "../../lib/schemas/auth.ts";

const TOKEN = "abcDEF0123456789-_abcDEF0123456789-_abcDEF0";
const KEY = Buffer.alloc(32, 1).toString("base64");

const saved = { key: process.env.SETUP_LINK_KEY, url: process.env.NEXTAUTH_URL };
const quietly = <T,>(run: () => T) => {
  const error = console.error;
  console.error = () => {};
  try {
    return run();
  } finally {
    console.error = error;
  }
};

beforeEach(() => {
  process.env.SETUP_LINK_KEY = KEY;
  process.env.NEXTAUTH_URL = "https://primeschoolhub.com";
});

afterEach(() => {
  // Assigning undefined would store the string "undefined".
  for (const [name, value] of [["SETUP_LINK_KEY", saved.key], ["NEXTAUTH_URL", saved.url]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

describe("hashToken", () => {
  test("is SHA-256 in lower-case hex, as the database CHECK requires", () => {
    assert.match(hashToken(TOKEN), /^[0-9a-f]{64}$/);
  });

  test("is stable, and differs between links", () => {
    assert.equal(hashToken(TOKEN), hashToken(TOKEN));
    assert.notEqual(hashToken(TOKEN), hashToken(`${TOKEN.slice(0, -1)}1`));
  });
});

describe("accountLinkUrl", () => {
  test("is built from NEXTAUTH_URL", () => {
    assert.equal(
      accountLinkUrl(TOKEN),
      `https://primeschoolhub.com${ACCOUNT_LINK_PATH}/${TOKEN}`,
    );
  });

  test("refuses to build a link without NEXTAUTH_URL", () => {
    delete process.env.NEXTAUTH_URL;
    assert.throws(() => accountLinkUrl(TOKEN));
  });
});

describe("encryptToken / decryptToken", () => {
  test("round-trips under the same key", () => {
    assert.equal(decryptToken(encryptToken(TOKEN)), TOKEN);
  });

  test("never stores the link in the clear, and differs each time", () => {
    const first = encryptToken(TOKEN)!;
    assert.ok(!first.includes(TOKEN));
    assert.notEqual(first, encryptToken(TOKEN));
  });

  test("a different key cannot read it", () => {
    const stored = encryptToken(TOKEN);
    process.env.SETUP_LINK_KEY = Buffer.alloc(32, 2).toString("base64");
    assert.equal(decryptToken(stored), null);
  });

  test("an altered copy is refused", () => {
    const [version, iv, tag, body] = encryptToken(TOKEN)!.split(".");
    // The first character, not the last: base64's last one can carry only
    // padding bits, so changing it may leave the bytes as they were.
    const altered = `${body.startsWith("A") ? "B" : "A"}${body.slice(1)}`;
    assert.equal(decryptToken([version, iv, tag, altered].join(".")), null);
  });

  test("nothing stored, or garbage, reads as nothing", () => {
    assert.equal(decryptToken(null), null);
    assert.equal(decryptToken("not.a.stored.copy"), null);
  });

  test("without a valid key, nothing is encrypted", () => {
    delete process.env.SETUP_LINK_KEY;
    assert.equal(quietly(() => encryptToken(TOKEN)), null);
    process.env.SETUP_LINK_KEY = Buffer.alloc(16, 1).toString("base64");
    assert.equal(quietly(() => encryptToken(TOKEN)), null);
  });
});

describe("setPasswordSchema", () => {
  const input = { token: TOKEN, newPassword: "a-good-password", confirmPassword: "a-good-password" };

  test("accepts a matching password of 8 or more", () => {
    assert.ok(setPasswordSchema.safeParse(input).success);
  });

  test("refuses a short password", () => {
    assert.ok(
      !setPasswordSchema.safeParse({ ...input, newPassword: "short", confirmPassword: "short" })
        .success,
    );
  });

  test("refuses passwords that do not match", () => {
    const result = setPasswordSchema.safeParse({ ...input, confirmPassword: "something-else" });
    assert.ok(!result.success);
    assert.deepEqual(result.error.issues[0].path, ["confirmPassword"]);
  });

  // Changed 2026-10-22: the field became `signInName`, a username or an email.
  test("a sign-in name is optional here, but checked when given", () => {
    assert.equal(setPasswordSchema.parse({ ...input, signInName: "" }).signInName, undefined);
    assert.equal(setPasswordSchema.parse({ ...input, signInName: " Jean.M " }).signInName, "jean.m");
    assert.ok(!setPasswordSchema.safeParse({ ...input, signInName: "j" }).success);
  });

  test("an email is accepted as the sign-in name, lower-cased, and checked", () => {
    assert.equal(
      setPasswordSchema.parse({ ...input, signInName: " Jean@School.RW " }).signInName,
      "jean@school.rw",
    );
    assert.ok(!setPasswordSchema.safeParse({ ...input, signInName: "jean@m" }).success);
  });

  test("needs no current password", () => {
    assert.ok(!("currentPassword" in setPasswordSchema.shape));
  });
});

describe("signInNameOf / accountSummary", () => {
  const account = (username: string | null, email: string | null, phone: string | null) => ({
    username,
    email,
    phone,
  });

  test("a username is the sign-in name; before usernames, the email", () => {
    assert.equal(signInNameOf(account("jean.m", "jean@school.rw", null)), "jean.m");
    assert.equal(signInNameOf(account(null, "admin@school.rw", null)), "admin@school.rw");
    assert.equal(signInNameOf(account(null, null, "+250788123456")), null);
  });

  test("a list line shows the username, then where links go", () => {
    assert.equal(accountSummary(account("jean.m", "jean@school.rw", "+250788123456")), "jean.m · jean@school.rw");
    assert.equal(accountSummary(account("jean.m", null, "+250788123456")), "jean.m · +250788123456");
    assert.equal(accountSummary(account(null, "admin@school.rw", null)), "admin@school.rw");
    assert.equal(accountSummary(account(null, null, "+250788123456")), "+250788123456");
  });
});

describe("composeAccountLinkSms", () => {
  const url = `https://primeschoolhub.com/set-password/${TOKEN}`;
  // 16:39 in Kigali (UTC+2).
  const expiresAt = new Date("2026-10-23T14:39:00Z");

  test("stays one SMS with a full production link", () => {
    for (const purpose of ["SETUP", "RESET"] as const) {
      const { body } = composeAccountLinkSms({ purpose, url, expiresAt });
      assert.equal(smsSegments(body), 1, body);
      assert.ok(body.includes(url));
    }
  });

  test("says what it is for, until when, and not to share it", () => {
    const { body } = composeAccountLinkSms({ purpose: "SETUP", url, expiresAt });
    assert.equal(body, `Prime School Hub account setup: ${url} Valid to 23/10/2026 16:39. Do not share.`);
    assert.ok(
      composeAccountLinkSms({ purpose: "RESET", url, expiresAt }).body.startsWith(
        "Prime School Hub password reset:",
      ),
    );
  });

  test("a longer address drops words, never the link, to stay one SMS", () => {
    for (const base of [
      "https://www.primeschoolhub.com",
      "https://schools.primeschoolhub-rwanda.example.com",
      "https://a-very-long-subdomain-for-testing.schools.primeschoolhub-rwanda.example.com",
    ]) {
      const long = `${base}/set-password/${TOKEN}`;
      for (const purpose of ["SETUP", "RESET"] as const) {
        const { body } = composeAccountLinkSms({ purpose, url: long, expiresAt });
        assert.equal(smsSegments(body), 1, `${body.length}: ${body}`);
        assert.ok(body.includes(long), "the link is whole");
      }
    }
  });

  test("the stored copy masks the link", () => {
    const { storedBody } = composeAccountLinkSms({ purpose: "SETUP", url, expiresAt });
    assert.ok(!storedBody.includes(TOKEN));
    assert.ok(storedBody.includes("/set-password/[link]"));
  });
});
