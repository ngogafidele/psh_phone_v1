import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { SmsProviderKind } from "../../lib/generated/prisma/enums.ts";
import { configuredProviders, pickProvider } from "../../lib/messaging/index.ts";
import {
  MIN_WEBHOOK_SECRET_LENGTH,
  errorFrom,
  parseDeliveryReport,
  parseSendResponse,
  parseStatusResponse,
  webhookSecretMatches,
} from "../../lib/messaging/pindo.ts";
import { toDeliveryState, withAccountHint } from "../../lib/messaging/provider.ts";

const TO = "+250787000000";

describe("Pindo send reply", () => {
  test("a 201 keeps sms_id and the status", () => {
    // As sent live on 2026-11-02 (context/pindo-api.md).
    const body = {
      item_count: 2,
      item_price: 0.01,
      remaining_balance: 4.970000000000001,
      report_id: "6dca9db6-d708-11f1-9d74-ded81c234fbe",
      sms_id: "out_sms_01M6F49AN2JJJ23HW566330862",
      status: "sent",
      to: TO,
      total_cost: 0.02,
    };

    assert.deepEqual(parseSendResponse(body, TO), {
      ok: true,
      providerMessageId: "out_sms_01M6F49AN2JJJ23HW566330862",
      providerStatus: "sent",
    });
  });

  test("a reply that says it failed is a failure", () => {
    const result = parseSendResponse({ sms_id: "x", status: "REJECTED" }, TO);
    assert.equal(result.ok, false);
  });

  test("accepted without an id: sent, untrackable", () => {
    assert.deepEqual(parseSendResponse({ status: "sent" }, TO), {
      ok: true,
      providerMessageId: null,
      providerStatus: "sent",
    });
  });
});

describe("Pindo status lookup", () => {
  test("ACCEPTED is still sent; DELIVRD is delivered; UNDELIV failed", () => {
    const state = (status: string) => {
      const result = parseStatusResponse({ status, err: null });
      return result.ok ? result.state : null;
    };

    assert.equal(state("ACCEPTED"), "sent");
    assert.equal(state("DELIVRD"), "delivered");
    assert.equal(state("UNDELIV"), "failed");
    assert.equal(state("EXPIRED"), "failed");
    assert.equal(state("REJECTED"), "failed");
    assert.equal(state("UNKNOWN"), "unknown");
  });

  test("err is the reason when it is text", () => {
    const result = parseStatusResponse({ status: "UNDELIV", err: "Absent subscriber" });
    assert.equal(result.ok && result.detail, "Absent subscriber");
  });

  test("no status is an error", () => {
    assert.equal(parseStatusResponse({}).ok, false);
  });
});

describe("Pindo errors", () => {
  test("the account's email never reaches a message", () => {
    const forbidden = {
      error: "403 Forbidden: someone@example.com does not have read access to <filtered>",
      message: "forbidden access",
      status: 403,
    };
    assert.doesNotMatch(errorFrom(403, forbidden, JSON.stringify(forbidden)), /@/);

    const other = { message: "owner someone@example.com is suspended", status: 500 };
    assert.doesNotMatch(errorFrom(500, other, JSON.stringify(other)), /someone@example\.com/);
  });

  test("a wrong number names the reason", () => {
    const body = { error: "to Wrong phone number format", message: "to Wrong phone number format", status: 409 };
    assert.equal(errorFrom(409, body, ""), "Pindo refused the number: to Wrong phone number format.");
  });

  test("an account refusal tells the school who can fix it", () => {
    assert.match(withAccountHint("Pindo rejected the API token."), /System Monitor/);
  });
});

describe("Pindo delivery report", () => {
  test("reads sms_id and status", () => {
    assert.deepEqual(
      parseDeliveryReport({
        sms_id: "out_sms_01H7DJEJ1YZKTNT8EDXY2C7YG9",
        modified_at: "2026-06-10T09:04:31",
        retries_count: 0,
        status: "DELIVRD",
      }),
      { smsId: "out_sms_01H7DJEJ1YZKTNT8EDXY2C7YG9", status: "DELIVRD" },
    );
  });

  test("a numeric sms_id, as in their older example, is read as text", () => {
    assert.deepEqual(parseDeliveryReport({ sms_id: 1058918, status: "DELIVRD" }), {
      smsId: "1058918",
      status: "DELIVRD",
    });
  });

  test("anything else is refused", () => {
    assert.equal(parseDeliveryReport(null), null);
    assert.equal(parseDeliveryReport([]), null);
    assert.equal(parseDeliveryReport({ sms_id: "x" }), null);
    assert.equal(parseDeliveryReport({ status: "DELIVRD" }), null);
  });
});

describe("webhook secret", () => {
  const secret = "s".repeat(MIN_WEBHOOK_SECRET_LENGTH);

  test("only the exact secret matches", () => {
    assert.equal(webhookSecretMatches(secret, secret), true);
    assert.equal(webhookSecretMatches(`${secret}x`, secret), false);
    assert.equal(webhookSecretMatches("", secret), false);
  });

  test("unset or too short, nothing matches", () => {
    assert.equal(webhookSecretMatches("", undefined), false);
    assert.equal(webhookSecretMatches("", ""), false);
    assert.equal(webhookSecretMatches("short", "short"), false);
  });
});

describe("toDeliveryState", () => {
  test("SwiftQom's words are unchanged", () => {
    assert.equal(toDeliveryState("queued"), "queued");
    assert.equal(toDeliveryState("sent"), "sent");
    assert.equal(toDeliveryState("delivered"), "delivered");
    assert.equal(toDeliveryState("failed"), "failed");
  });
});

describe("choosing the provider", () => {
  test("configured: SwiftQom by its key, Pindo by its token and sender ID", () => {
    assert.deepEqual(configuredProviders({}), []);
    assert.deepEqual(configuredProviders({ SWIFTQOM_API_KEY: "k" }), [SmsProviderKind.SWIFTQOM]);
    assert.deepEqual(configuredProviders({ PINDO_API_TOKEN: "t" }), []);
    assert.deepEqual(
      configuredProviders({ SWIFTQOM_API_KEY: "k", PINDO_API_TOKEN: "t", PINDO_SENDER_ID: "PindoTest" }),
      [SmsProviderKind.SWIFTQOM, SmsProviderKind.PINDO],
    );
  });

  test("the choice if it can send, else the first configured, else the log", () => {
    const both = [SmsProviderKind.SWIFTQOM, SmsProviderKind.PINDO];

    assert.equal(pickProvider(SmsProviderKind.PINDO, both), SmsProviderKind.PINDO);
    assert.equal(pickProvider(null, both), SmsProviderKind.SWIFTQOM);
    assert.equal(pickProvider(SmsProviderKind.PINDO, [SmsProviderKind.SWIFTQOM]), SmsProviderKind.SWIFTQOM);
    assert.equal(pickProvider(SmsProviderKind.SWIFTQOM, []), SmsProviderKind.LOG);
    assert.equal(pickProvider(SmsProviderKind.LOG, both), SmsProviderKind.SWIFTQOM);
  });
});
