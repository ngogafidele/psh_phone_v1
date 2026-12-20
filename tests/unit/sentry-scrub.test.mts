import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  SENTRY_DATA_COLLECTION,
  scrubBreadcrumb,
  scrubEvent,
  scrubSpan,
  scrubText,
  scrubUrl,
  type SentryBreadcrumb as Breadcrumb,
  type SentryErrorEvent as ErrorEvent,
  type SentrySpan,
} from "../../lib/sentry-scrub.ts";

describe("scrubText", () => {
  test("replaces an account link's token and the Pindo webhook secret", () => {
    assert.equal(
      scrubText("GET https://primeschoolhub.com/set-password/abc123XYZ_-9 failed"),
      "GET https://primeschoolhub.com/set-password/[token] failed",
    );
    assert.equal(
      scrubText("POST /api/webhooks/pindo/0123456789abcdef0123456789abcdef"),
      "POST /api/webhooks/pindo/[secret]",
    );
  });

  test("masks Rwandan mobiles in every written form", () => {
    for (const phone of ["0788123456", "250788123456", "+250788123456"]) {
      assert.equal(scrubText(`could not text ${phone}.`), "could not text [phone].");
    }
  });

  test("leaves other numbers alone", () => {
    assert.equal(scrubText("KHA20260027 has 40 points"), "KHA20260027 has 40 points");
    assert.equal(scrubText("id 107881234567"), "id 107881234567");
  });

  test("masks email addresses", () => {
    assert.equal(scrubText("Pindo 403 for owner@example.rw"), "Pindo 403 for [email]");
  });

  test("drops a query string after a path, where search boxes put names", () => {
    assert.equal(
      scrubText("GET /schools/s1/students/list?q=Uwase&page=2 500"),
      "GET /schools/s1/students/list 500",
    );
  });
});

describe("scrubUrl", () => {
  test("drops the query string and fragment", () => {
    assert.equal(
      scrubUrl("https://primeschoolhub.com/schools/s1/students/list?q=Uwase#top"),
      "https://primeschoolhub.com/schools/s1/students/list",
    );
  });
});

describe("scrubEvent", () => {
  test("keeps only the request's method and cleaned URL", () => {
    const event = scrubEvent({
      type: undefined,
      request: {
        method: "POST",
        url: "https://primeschoolhub.com/set-password/tok123?x=1",
        cookies: { "next-auth.session-token": "secret" },
        headers: { cookie: "secret", "user-agent": "x" },
        data: { password: "hunter2" },
        query_string: "x=1",
      },
    } as ErrorEvent);

    assert.deepEqual(event.request, {
      method: "POST",
      url: "https://primeschoolhub.com/set-password/[token]",
    });
  });

  test("keeps only the user's id", () => {
    const event = scrubEvent({
      type: undefined,
      user: { id: "u1", email: "a@b.rw", username: "uwase", ip_address: "1.2.3.4" },
    } as ErrorEvent);
    assert.deepEqual(event.user, { id: "u1" });

    const anonymous = scrubEvent({ type: undefined, user: { ip_address: "1.2.3.4" } } as ErrorEvent);
    assert.equal(anonymous.user, undefined);
  });

  test("cleans messages, exception values, extra data and breadcrumbs", () => {
    const event = scrubEvent({
      type: undefined,
      message: "[sms:broadcast] delivery stopped for 0788123456",
      exception: { values: [{ type: "Error", value: "Resend refused owner@example.rw" }] },
      extra: { arguments: ["[sms:check-all]", { to: "+250722000111", nested: ["x@y.com"] }] },
      breadcrumbs: [{ category: "navigation", data: { from: "/set-password/abc", to: "/login?next=/x" } }],
    } as ErrorEvent);

    assert.equal(event.message, "[sms:broadcast] delivery stopped for [phone]");
    assert.equal(event.exception?.values?.[0]?.value, "Resend refused [email]");
    assert.deepEqual(event.extra, {
      arguments: ["[sms:check-all]", { to: "[phone]", nested: ["[email]"] }],
    });
    assert.deepEqual(event.breadcrumbs?.[0]?.data, { from: "/set-password/[token]", to: "/login" });
  });
});

describe("scrubBreadcrumb and scrubSpan", () => {
  test("clean a fetch breadcrumb's URL", () => {
    const breadcrumb = scrubBreadcrumb({
      category: "fetch",
      data: { url: "https://primeschoolhub.com/api/webhooks/pindo/s3cr3t", method: "POST" },
    } as Breadcrumb);
    assert.deepEqual(breadcrumb.data, {
      url: "https://primeschoolhub.com/api/webhooks/pindo/[secret]",
      method: "POST",
    });
  });

  test("clean a span's name and attributes", () => {
    const span = scrubSpan({
      name: "GET /set-password/abc?x=1",
      attributes: { "url.full": "https://primeschoolhub.com/students/list?q=Uwase", "http.status": 500 },
    } as unknown as SentrySpan);
    assert.equal(span.name, "GET /set-password/[token]");
    assert.deepEqual(span.attributes, {
      "url.full": "https://primeschoolhub.com/students/list",
      "http.status": 500,
    });
  });
});

describe("SENTRY_DATA_COLLECTION", () => {
  test("turns off every kind of collected data", () => {
    assert.deepEqual(SENTRY_DATA_COLLECTION, {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
    });
  });
});
