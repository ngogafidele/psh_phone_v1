import { createHash, timingSafeEqual } from "node:crypto";

import {
  toDeliveryState,
  type DeliveryStatusResult,
  type SmsProvider,
  type SmsRequest,
  type SmsResult,
} from "./provider.ts";

/**
 * Pindo (pindo.io), the Rwandan SMS gateway kept as the backup to SwiftQom
 * (decided 2026-11-03). Their docs and the live API as probed on 2026-11-02
 * are in `context/pindo-api.md`:
 *
 *   base    https://api.pindo.io/v1
 *   auth    Authorization: Bearer <token>
 *   send    POST /sms/          { to, text, sender }  → 201 { sms_id, status, item_count, … }
 *   status  GET  /sms/{sms_id}  (undocumented, works) → { status: ACCEPTED | DELIVRD | UNDELIV | … }
 *
 * `to` is E.164 with the "+", as `normaliseRwandanPhone` gives it. Texts over
 * 160 characters are split into parts and arrive whole. Delivery reports are
 * also pushed to `app/api/webhooks/pindo/[secret]/route.ts`.
 *
 *   PINDO_API_TOKEN     required; without it Pindo cannot be chosen
 *   PINDO_SENDER_ID     required ("PindoTest" until our own is approved)
 *   PINDO_API_URL       optional base override
 *
 * Their error bodies are `{ error, message, status }`, and a 403's message
 * holds the account's email address, so a reply's wording is never passed on
 * without the address taken out.
 */

export const DEFAULT_BASE_URL = "https://api.pindo.io/v1";

/**
 * How long to wait for Pindo before giving up: 45 s, as SwiftQom (raised from
 * 10 s on 2026-11-17). Kept under Nginx's default 60 s proxy timeout, since a
 * discipline or permission text is sent while the person waits for the page.
 */
const TIMEOUT_MS = 45_000;

type Json = Record<string, unknown>;

type Reply =
  | { ok: true; status: number; body: Json | null }
  | { ok: false; error: string; status: number | null; stopsBatch: boolean };

export type PindoConfig = {
  token: string;
  baseUrl: string;
  senderId: string;
};

export function pindoConfigFromEnv(): PindoConfig | null {
  const token = process.env.PINDO_API_TOKEN;
  const senderId = process.env.PINDO_SENDER_ID;

  if (!token || !senderId) {
    return null;
  }

  return {
    token,
    baseUrl: (process.env.PINDO_API_URL || DEFAULT_BASE_URL).replace(/\/+$/, ""),
    senderId,
  };
}

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

/** Their wording, with any email address taken out. */
function reasonOf(body: Json | null, raw: string): string | null {
  const reason = text(body?.message) ?? text(body?.error) ?? (raw ? raw.slice(0, 200) : null);

  return reason ? reason.replace(/\S+@\S+/g, "[account]") : null;
}

/**
 * Whether a refusal is about the account rather than the message: a bad token,
 * a forbidden sender, the rate limit, or no balance. The next message would
 * get the same answer. A 409 is about the number, so it is not one.
 */
function isAccountRefusal(status: number, reason: string | null): boolean {
  return (
    status === 401 ||
    status === 402 ||
    status === 403 ||
    status === 429 ||
    /insufficient|balance|credit|fund/i.test(reason ?? "")
  );
}

export function errorFrom(status: number, body: Json | null, raw: string): string {
  const reason = reasonOf(body, raw);

  if (status === 401) {
    return "Pindo rejected the API token. Check PINDO_API_TOKEN.";
  }

  if (status === 403) {
    // The reason names the account; nothing in it helps a school.
    return "Pindo refused the request (HTTP 403). Check PINDO_API_TOKEN and PINDO_SENDER_ID.";
  }

  if (status === 429) {
    return "Pindo's rate limit was reached (HTTP 429). Try again shortly.";
  }

  // "to Wrong phone number format", an unsupported telco or country.
  if (status === 409) {
    return `Pindo refused the number${reason ? `: ${reason}` : ""}.`;
  }

  return `Pindo rejected the request (HTTP ${status})${reason ? `: ${reason}` : ""}`;
}

async function call(config: PindoConfig, method: "GET" | "POST", path: string, payload?: Json): Promise<Reply> {
  try {
    const response = await fetch(`${config.baseUrl}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${config.token}`,
      },
      body: payload ? JSON.stringify(payload) : undefined,
      // A hung request must not hold the action open indefinitely.
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const raw = await response.text().catch(() => "");
    let body: Json | null = null;

    try {
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      body = isObject(parsed) ? parsed : null;
    } catch {
      body = null;
    }

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: errorFrom(response.status, body, raw),
        stopsBatch: isAccountRefusal(response.status, reasonOf(body, raw)),
      };
    }

    return { ok: true, status: response.status, body };
  } catch (error) {
    // Network failure, DNS, or the timeout above.
    // Not a stopper: one timeout says nothing about the next request.
    return {
      ok: false,
      status: null,
      stopsBatch: false,
      error:
        error instanceof Error ? `Pindo request failed: ${error.message}` : "Pindo request failed.",
    };
  }
}

/** The 201 reply: `{ sms_id, status: "sent", item_count, total_cost, remaining_balance, … }`. */
export function parseSendResponse(body: Json | null, to: string): SmsResult {
  const providerStatus = text(body?.status);

  if (toDeliveryState(providerStatus) === "failed") {
    return { ok: false, error: `Pindo did not accept ${to} (${providerStatus}).` };
  }

  // Accepted without an id: sent, but delivery cannot be tracked for this one.
  return { ok: true, providerMessageId: text(body?.sms_id), providerStatus };
}

/**
 * The lookup reply: the whole record. `status` is a delivery-report code.
 * `err` is null on every delivered text seen so far; what it holds on a
 * failure is not known yet, so it is read only when it is plain text.
 */
export function parseStatusResponse(body: Json | null): DeliveryStatusResult {
  const providerStatus = text(body?.status);

  if (!providerStatus) {
    return { ok: false, error: "Pindo returned no status for that message." };
  }

  return {
    ok: true,
    state: toDeliveryState(providerStatus),
    providerStatus,
    detail: text(body?.err),
    // `donedate` stayed null even on delivered texts; the caller uses now.
    deliveredAt: null,
  };
}

export type PindoDeliveryReport = { smsId: string; status: string };

/**
 * A delivery report pushed to the webhook:
 * `{ sms_id, status: "DELIVRD", modified_at, retries_count }`. The docs also
 * show an older numeric `sms_id`, so a number is read as text.
 */
export function parseDeliveryReport(body: unknown): PindoDeliveryReport | null {
  if (!isObject(body)) return null;

  const smsId =
    typeof body.sms_id === "number" ? String(body.sms_id) : text(body.sms_id);
  const status = text(body.status);

  return smsId && status ? { smsId, status } : null;
}

/** Shorter than this, PINDO_WEBHOOK_SECRET is treated as unset: it is the only guard. */
export const MIN_WEBHOOK_SECRET_LENGTH = 32;

/**
 * Whether the secret in a webhook URL is ours. Pindo signs nothing, so this is
 * the route's only guard. Both sides are hashed first, so the comparison takes
 * the same time whatever was sent and however long it was.
 */
export function webhookSecretMatches(given: string, expected: string | undefined): boolean {
  if (!expected || expected.length < MIN_WEBHOOK_SECRET_LENGTH) return false;

  const digest = (value: string) => createHash("sha256").update(value).digest();

  return timingSafeEqual(digest(given), digest(expected));
}

export function createPindoProvider(): SmsProvider {
  const config = pindoConfigFromEnv();

  return {
    name: "pindo",

    async send(request: SmsRequest): Promise<SmsResult> {
      if (!config) {
        return {
          ok: false,
          error: "Pindo is not configured (PINDO_API_TOKEN or PINDO_SENDER_ID is unset).",
          stopsBatch: true,
        };
      }

      const reply = await call(config, "POST", "/sms/", {
        to: request.to,
        text: request.body,
        sender: config.senderId,
      });

      if (!reply.ok) {
        return { ok: false, error: reply.error, stopsBatch: reply.stopsBatch };
      }

      return parseSendResponse(reply.body, request.to);
    },

    async checkDelivery({ providerMessageId }): Promise<DeliveryStatusResult> {
      if (!config) {
        return { ok: false, error: "Pindo is not configured (PINDO_API_TOKEN or PINDO_SENDER_ID is unset)." };
      }

      const reply = await call(config, "GET", `/sms/${encodeURIComponent(providerMessageId)}`);

      if (!reply.ok) {
        return {
          ok: false,
          error:
            reply.status === 404 || reply.status === 403
              ? "Pindo has no record of that message."
              : reply.error,
        };
      }

      return parseStatusResponse(reply.body);
    },
  };
}
