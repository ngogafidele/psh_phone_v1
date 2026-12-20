import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";

import { getEmailProvider } from "../../lib/email/index.ts";
import { createResendProvider } from "../../lib/email/resend.ts";
import {
  composeAccountLinkEmail,
  composeSupportReplyEmail,
  composeSupportWaitingEmail,
  formatExpiry,
} from "../../lib/email/templates.ts";

const URL_ = "https://primeschoolhub.com/set-password/abcDEF0123456789-_abcDEF0123456789-_abcDEF0";
// 16:39 in Kigali (UTC+2).
const EXPIRES = new Date("2026-10-23T14:39:00Z");

describe("support emails", () => {
  const url = "https://primeschoolhub.com/system/support";
  const entry = (userName: string) => ({ userName, schoolName: "Kigali Heights", since: EXPIRES });

  test("monitors are told who waits, where and since when", () => {
    const two = composeSupportWaitingEmail({ name: "M", url, waiting: [entry("<b>A</b>"), entry("B")] });
    assert.equal(two.subject, "Support: 2 people are waiting for an answer");
    assert.ok(two.text.includes("- B, Kigali Heights (since 23 Oct 2026, 16:39, Kigali time)"));
    assert.ok(two.text.includes(url) && two.html.includes(`href="${url}"`));
    assert.ok(two.html.includes("&lt;b&gt;A&lt;/b&gt;") && !two.html.includes("<b>A"));
    const one = composeSupportWaitingEmail({ name: "M", url, waiting: [entry("A")] });
    assert.equal(one.subject, "Support: someone is waiting for an answer");
  });

  test("a user is told there is a reply, and where to read it", () => {
    const email = composeSupportReplyEmail({ name: "Aline", schoolName: "Kigali Heights", url });
    assert.equal(email.subject, "You have a reply from Prime School Hub Support");
    assert.ok(email.text.includes("at Kigali Heights") && email.text.includes("press Support"));
    assert.ok(email.html.includes("disappear 7 days"));
  });
});

describe("composeAccountLinkEmail", () => {
  const setup = composeAccountLinkEmail({
    purpose: "SETUP",
    name: "Uwase Aline",
    url: URL_,
    expiresAt: EXPIRES,
    context: "Kigali Heights Academy",
  });

  // Changed 2026-10-22: an account with an email signs in with it and chooses
  // no username, so the email asks only for a password.
  test("a setup email asks for a password and names the email as the sign-in, at the school", () => {
    assert.equal(setup.subject, "Set up your Prime School Hub account");
    assert.match(setup.text, /^Hello Uwase Aline,/);
    assert.match(
      setup.text,
      /at Kigali Heights Academy\. You will sign in with this email address\. Open this link to choose your password:/,
    );
  });

  test("carries the link exactly, in both versions", () => {
    assert.ok(setup.text.includes(`\n${URL_}\n`));
    assert.ok(setup.html.includes(`href="${URL_}"`));
  });

  test("gives the expiry in Kigali time, and says not to reply", () => {
    assert.equal(formatExpiry(EXPIRES), "23 Oct 2026, 16:39");
    assert.ok(setup.text.includes("expires on 23 Oct 2026, 16:39 (Kigali time)"));
    assert.ok(setup.text.includes("Please do not reply to this email"));
  });

  test("a reset email asks only for a new password", () => {
    const reset = composeAccountLinkEmail({
      purpose: "RESET",
      name: "Uwase Aline",
      url: URL_,
      expiresAt: EXPIRES,
      context: null,
    });
    assert.equal(reset.subject, "Reset your Prime School Hub password");
    assert.ok(reset.text.includes("has been reset. Open this link to choose a new one:"));
    assert.ok(!reset.text.includes("username"));
  });

  test("a monitor is told their role, not a school", () => {
    const monitor = composeAccountLinkEmail({
      purpose: "SETUP",
      name: "M",
      url: URL_,
      expiresAt: EXPIRES,
      context: "as a System Monitor",
    });
    assert.ok(monitor.text.includes("on Prime School Hub as a System Monitor."));
  });

  test("escapes names in the HTML", () => {
    const hostile = composeAccountLinkEmail({
      purpose: "SETUP",
      name: `<img src=x onerror="alert(1)">`,
      url: URL_,
      expiresAt: EXPIRES,
      context: "A & B <School>",
    });
    assert.ok(!hostile.html.includes("<img"));
    assert.ok(hostile.html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
    assert.ok(hostile.html.includes("A &amp; B &lt;School&gt;"));
  });
});

describe("createResendProvider", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  const request = {
    to: "aline@example.com",
    subject: "S",
    text: "T",
    html: "<p>H</p>",
    idempotencyKey: "row-1",
  };

  test("sends to Resend with the key, sender and idempotency key, and returns its id", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ id: "re-123" }), { status: 200 });
    }) as typeof fetch;

    const result = await createResendProvider("re_key", "Prime School Hub <info@primeschoolhub.com>").send(request);

    assert.deepEqual(result, { ok: true, providerMessageId: "re-123" });
    assert.equal(seen?.url, "https://api.resend.com/emails");
    const headers = seen?.init.headers as Record<string, string>;
    assert.equal(headers.Authorization, "Bearer re_key");
    assert.equal(headers["Idempotency-Key"], "row-1");
    const body = JSON.parse(String(seen?.init.body));
    assert.equal(body.from, "Prime School Hub <info@primeschoolhub.com>");
    assert.deepEqual(body.to, ["aline@example.com"]);
  });

  test("a refusal is a result with Resend's message, not an exception", async () => {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ name: "validation_error", message: "Invalid `to` field." }), {
        status: 422,
      })) as typeof fetch;

    assert.deepEqual(await createResendProvider("k", "f").send(request), {
      ok: false,
      error: "Resend refused it: Invalid `to` field.",
    });
  });

  test("an unreachable Resend is a result too", async () => {
    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;

    assert.deepEqual(await createResendProvider("k", "f").send(request), {
      ok: false,
      error: "Resend could not be reached.",
    });
  });
});

describe("getEmailProvider", () => {
  const saved = {
    key: process.env.RESEND_API_KEY,
    from: process.env.EMAIL_FROM,
    env: process.env.NODE_ENV,
  };
  // Assigning undefined to process.env stores the string "undefined", so
  // absent values are deleted instead.
  const restore = (name: string, value: string | undefined) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };
  afterEach(() => {
    restore("RESEND_API_KEY", saved.key);
    restore("EMAIL_FROM", saved.from);
    restore("NODE_ENV", saved.env);
  });

  test("Resend when both values are set", () => {
    process.env.RESEND_API_KEY = "re_key";
    process.env.EMAIL_FROM = "Prime School Hub <info@primeschoolhub.com>";
    assert.equal(getEmailProvider().name, "resend");
  });

  test("in production without them, emails report not sent, so the link is shown", async () => {
    delete process.env.RESEND_API_KEY;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    const provider = getEmailProvider();
    assert.equal(provider.name, "unconfigured");
    const result = await provider.send({ to: "a@b.rw", subject: "", text: "", html: "", idempotencyKey: "x" });
    assert.equal(result.ok, false);
  });

  test("in development without them, emails are only printed", () => {
    delete process.env.RESEND_API_KEY;
    (process.env as Record<string, string | undefined>).NODE_ENV = "development";
    assert.equal(getEmailProvider().name, "log");
  });
});
