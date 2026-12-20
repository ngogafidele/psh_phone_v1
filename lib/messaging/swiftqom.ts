import {
  toDeliveryState,
  type DeliveryStatusResult,
  type SmsProvider,
  type SmsRequest,
  type SmsResult,
} from "./provider.ts";

/**
 * SwiftQom (Qonics), the Rwandan bulk-SMS platform.
 *
 * Their published docs (kept in `context/swiftqom-api.md`) describe an API on
 * `api.swiftqom.com` that does not exist — the host has no DNS record. What
 * follows is the live API as probed on 2026-09-24, recorded in the "Live API"
 * section of that file:
 *
 *   base   https://swiftqom.io/api/dev/api/v1
 *   auth   x-api-key header (a Bearer token is rejected)
 *   send   POST /send_sms    { phone, sender_id, message }
 *   status POST /sms_status  { phone, message_id }
 *
 * `phone` is one number, 12 digits, no "+" (250788123456). `sender_id` is
 * required — there is no account default — and at least 3 characters.
 *
 *   SWIFTQOM_API_KEY     required; without it the log driver is used instead
 *   SWIFTQOM_SENDER_ID   required to send
 *   SWIFTQOM_API_URL     optional base override
 *
 * The success reply of a real send has not been observed yet, so reading the
 * message id out of it stays forgiving. `node scripts/check-swiftqom.mts
 * --send <phone>` shows it.
 *
 * The sender ID must be approved by SwiftQom and registered with RURA before
 * real traffic will be delivered, which is a paperwork lead time rather than a
 * code change.
 */

export const DEFAULT_BASE_URL = "https://swiftqom.io/api/dev/api/v1";

/**
 * How long to wait for SwiftQom before giving up. Raised from 10 s on
 * 2026-11-17 after a send timed out: a reply that comes late may still mean
 * the text went, so giving up early risks a parent texted twice on retry.
 * Kept under Nginx's default 60 s proxy timeout, since a discipline or
 * permission text is sent while the person waits for the page.
 */
const TIMEOUT_MS = 45_000;

type Json = Record<string, unknown>;

type Reply =
  | { ok: true; status: number; body: Json | null }
  | { ok: false; error: string; status: number | null; stopsBatch: boolean };

export type SwiftQomConfig = {
  apiKey: string;
  baseUrl: string;
  senderId: string | null;
};

export function swiftQomConfigFromEnv(): SwiftQomConfig | null {
  const apiKey = process.env.SWIFTQOM_API_KEY;

  if (!apiKey) {
    return null;
  }

  return {
    apiKey,
    baseUrl: (process.env.SWIFTQOM_API_URL || DEFAULT_BASE_URL).replace(/\/+$/, ""),
    senderId: process.env.SWIFTQOM_SENDER_ID || null,
  };
}

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

/**
 * Cloudflare sits in front of swiftqom.io. When its bot protection distrusts
 * the caller — typically a hosting provider's IP — it answers 403/503 with an
 * HTML "Just a moment..." challenge that a server can never solve, so the
 * request never reaches SwiftQom. Only SwiftQom can lift it, by allowlisting
 * the server's IP or exempting `/api/` from the challenge.
 */
function isCloudflareBlock(status: number, body: Json | null, raw: string): boolean {
  return (
    body === null &&
    (status === 403 || status === 503) &&
    /just a moment|cf-chl|challenge-platform|attention required|cloudflare/i.test(raw)
  );
}

/** Their error body is `{ message, status: 400, trace_id }`. */
function errorFrom(status: number, body: Json | null, raw: string): string {
  if (isCloudflareBlock(status, body, raw)) {
    return `SwiftQom's Cloudflare protection blocked this server (HTTP ${status}). Ask SwiftQom to allowlist the server's IP address for API access.`;
  }

  const reason = text(body?.message) ?? (raw ? raw.slice(0, 200) : null);

  // A bad key is a 400 here, not a 401.
  if (status === 401 || /invalid api key/i.test(reason ?? "")) {
    return "SwiftQom rejected the API key. Check SWIFTQOM_API_KEY.";
  }

  if (status === 429) {
    return "SwiftQom's rate limit was reached (HTTP 429). Try again shortly.";
  }

  return `SwiftQom rejected the request (HTTP ${status})${reason ? `: ${reason}` : ""}`;
}

/**
 * Whether a refusal is about the account rather than the message: a bad key,
 * the rate limit, a Cloudflare block of this server, or no credit ("Not enough credit to send message to RW",
 * HTTP 400). The next message would get the same answer.
 */
function isAccountRefusal(status: number, body: Json | null, raw: string): boolean {
  const reason = text(body?.message) ?? raw;

  return (
    status === 401 ||
    status === 429 ||
    isCloudflareBlock(status, body, raw) ||
    /invalid api key/i.test(reason) ||
    /not enough credit|insufficient (credit|balance)/i.test(reason)
  );
}

async function call(
  config: SwiftQomConfig,
  method: "GET" | "POST",
  path: string,
  payload?: Json,
): Promise<Reply> {
  try {
    const response = await fetch(`${config.baseUrl}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "x-api-key": config.apiKey,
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
        stopsBatch: isAccountRefusal(response.status, body, raw),
      };
    }

    // A 2xx whose body says otherwise is still an error: `status` is a
    // number on the live API, "error" in the docs.
    const claimed = body?.status;

    if (
      (typeof claimed === "number" && claimed >= 400) ||
      (typeof claimed === "string" && claimed.toLowerCase() === "error")
    ) {
      const code = typeof claimed === "number" ? claimed : response.status;
      return {
        ok: false,
        status: code,
        error: errorFrom(code, body, raw),
        stopsBatch: isAccountRefusal(code, body, raw),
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
        error instanceof Error
          ? `SwiftQom request failed: ${error.message}`
          : "SwiftQom request failed.",
    };
  }
}

const digitsOf = (phone: unknown) =>
  typeof phone === "string" ? phone.replace(/\D/g, "") : "";

/**
 * The send reply is `{ status, data: [{ recipient, message_id, status }] }`.
 *
 * Picks the entry for our number rather than trusting the first one, and
 * treats a reply that does not mention our number as a failure: "accepted"
 * with no trace of the recipient is not something to record as sent.
 */
export function parseSendResponse(body: Json | null, to: string): SmsResult {
  const data = body?.data;
  const entries = Array.isArray(data) ? data.filter(isObject) : isObject(data) ? [data] : [];

  const entry =
    entries.find((candidate) => digitsOf(candidate.recipient ?? candidate.phone) === digitsOf(to)) ??
    // A single-recipient send that simply omits the number is still ours.
    (entries.length === 1 && !entries[0]!.recipient && !entries[0]!.phone ? entries[0] : undefined);

  if (!entry) {
    if (entries.length === 0) {
      // Accepted without per-recipient detail. Sent, id unknown — delivery
      // just cannot be tracked for this one.
      return { ok: true, providerMessageId: text(body?.message_id) ?? text(body?.id), providerStatus: null };
    }

    return { ok: false, error: `SwiftQom did not accept ${to}.` };
  }

  const providerStatus = text(entry.status);

  if (toDeliveryState(providerStatus) === "failed") {
    return {
      ok: false,
      error: `SwiftQom did not accept ${to}${
        text(entry.error_message) ? `: ${text(entry.error_message)}` : "."
      }`,
    };
  }

  return {
    ok: true,
    providerMessageId: text(entry.message_id) ?? text(entry.id),
    providerStatus,
  };
}

/**
 * The status reply. Its documented schema (`data.phone`, `data.status`,
 * `data.error_message`) and its prose (`recipient`, `delivered_at`) disagree,
 * so both spellings are read.
 */
export function parseStatusResponse(body: Json | null): DeliveryStatusResult {
  const data = Array.isArray(body?.data) ? body.data.find(isObject) : body?.data;
  const entry = isObject(data) ? data : null;

  if (!entry) {
    return { ok: false, error: "SwiftQom returned no status for that message." };
  }

  const providerStatus = text(entry.status);
  const deliveredRaw = text(entry.delivered_at);
  const deliveredAt = deliveredRaw ? new Date(deliveredRaw) : null;

  return {
    ok: true,
    state: toDeliveryState(providerStatus),
    providerStatus,
    detail: text(entry.error_message),
    deliveredAt: deliveredAt && !Number.isNaN(deliveredAt.getTime()) ? deliveredAt : null,
  };
}

export type SwiftQomSender = { senderId: string; status: string | null };

/**
 * The sender IDs on the account, for the configuration check — read-only and
 * free, which is what makes it the right way to prove a key works before a
 * guardian is texted with it. An account with none answers 204, no body.
 *
 * The live API has no balance endpoint, whatever the docs say.
 */
export async function fetchSwiftQomSenders(
  config: SwiftQomConfig,
): Promise<{ ok: true; senders: SwiftQomSender[] } | { ok: false; error: string }> {
  const reply = await call(config, "GET", "/sender_id");

  if (!reply.ok) {
    return { ok: false, error: reply.error };
  }

  const list = Array.isArray(reply.body?.data) ? reply.body.data.filter(isObject) : [];

  return {
    ok: true,
    senders: list.flatMap((row) => {
      const senderId = text(row.sender_id);
      return senderId ? [{ senderId, status: text(row.status) }] : [];
    }),
  };
}

/** E.164 to what SwiftQom accepts: 12 digits, no "+". */
export function toSwiftQomPhone(e164: string) {
  return e164.replace(/\D/g, "");
}

export function createSwiftQomProvider(): SmsProvider {
  const config = swiftQomConfigFromEnv();

  return {
    name: "swiftqom",

    async send(request: SmsRequest): Promise<SmsResult> {
      if (!config) {
        return {
          ok: false,
          error: "SwiftQom is not configured (SWIFTQOM_API_KEY is unset).",
          stopsBatch: true,
        };
      }

      if (!config.senderId) {
        // Checked here rather than left to their validation error, which
        // names a Go struct field rather than the setting to change.
        return {
          ok: false,
          error: "SwiftQom needs a sender ID to send (SWIFTQOM_SENDER_ID is unset).",
          stopsBatch: true,
        };
      }

      const reply = await call(config, "POST", "/send_sms", {
        phone: toSwiftQomPhone(request.to),
        sender_id: config.senderId,
        message: request.body,
      });

      if (!reply.ok) {
        return { ok: false, error: reply.error, stopsBatch: reply.stopsBatch };
      }

      return parseSendResponse(reply.body, request.to);
    },

    async checkDelivery({ providerMessageId, to }): Promise<DeliveryStatusResult> {
      if (!config) {
        return { ok: false, error: "SwiftQom is not configured (SWIFTQOM_API_KEY is unset)." };
      }

      const reply = await call(config, "POST", "/sms_status", {
        phone: toSwiftQomPhone(to),
        message_id: providerMessageId,
      });

      if (!reply.ok) {
        return {
          ok: false,
          error:
            reply.status === 404
              ? "SwiftQom has no record of that message."
              : reply.error,
        };
      }

      return parseStatusResponse(reply.body);
    },
  };
}
