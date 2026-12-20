/**
 * The SMS provider boundary.
 *
 * Everything the rest of the app knows about sending an SMS is this shape.
 * SwiftQom's published documentation does not match their live API (see
 * `context/swiftqom-api.md`), so keeping their HTTP contract behind this
 * interface means a correction to it changes one file rather than the
 * discipline feature.
 *
 * It never throws. A provider that is down, slow, or misconfigured is an
 * ordinary outcome for this feature, not an exception: the caller records the
 * failure against the message and the school can retry.
 */

export type SmsRequest = {
  /** E.164, e.g. +250788123456. Normalised before it reaches here. */
  to: string;
  body: string;
};

export type SmsResult =
  | { ok: true; providerMessageId: string | null; providerStatus: string | null }
  | {
      ok: false;
      error: string;
      /**
       * The refusal is about the account, not this message — no credit, a
       * rejected key, the rate limit. Every other message would fail the same
       * way, so a batch stops rather than spending a request per guardian to
       * learn it again.
       */
      stopsBatch?: boolean;
    };

/**
 * Where a message has got to on the provider's side.
 *
 * "Accepted" is not "delivered": a send only means the provider queued it.
 * `unknown` covers any status word the provider uses that is not listed here —
 * it is recorded but changes nothing, rather than being guessed at.
 */
export type DeliveryState = "queued" | "sent" | "delivered" | "failed" | "unknown";

export type DeliveryStatusResult =
  | {
      ok: true;
      state: DeliveryState;
      /** The provider's own word, as it said it, for the record. */
      providerStatus: string | null;
      /** Why it failed, when the provider says. */
      detail: string | null;
      deliveredAt: Date | null;
    }
  | { ok: false; error: string };

export type SmsProvider = {
  /** Identifies the driver in logs and in the health line on screen. */
  readonly name: string;
  send(request: SmsRequest): Promise<SmsResult>;
  /** Absent when the driver cannot report delivery (the log driver). */
  checkDelivery?(message: {
    providerMessageId: string;
    /** E.164 — SwiftQom looks a message up by id and number together. */
    to: string;
  }): Promise<DeliveryStatusResult>;
};

/**
 * An account refusal (`stopsBatch`) can only be fixed from outside the school:
 * the provider's account, or a switch of provider on /system. Said to whoever
 * reads the failure, so a school knows who to ask.
 */
export function withAccountHint(error: string) {
  return `${error} Ask your System Monitor to fix the SMS account or switch the SMS provider.`;
}

export function toDeliveryState(raw: unknown): DeliveryState {
  if (typeof raw !== "string") {
    return "unknown";
  }

  // The docs write these lowercase in JSON and capitalised in prose. Pindo
  // answers in SMPP delivery-report codes: ACCEPTED, DELIVRD, UNDELIV.
  switch (raw.trim().toLowerCase()) {
    case "queued":
    case "pending":
      return "queued";
    case "sent":
    case "accepted":
      return "sent";
    case "delivered":
    case "delivrd":
      return "delivered";
    case "failed":
    case "undelivered":
    case "undeliv":
    case "rejected":
    case "expired":
      return "failed";
    default:
      return "unknown";
  }
}

/** Rwandan numbers, to E.164. Returns null when it cannot be made sense of. */
export function normaliseRwandanPhone(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, "");

  // Already international.
  if (/^\+2507\d{8}$/.test(digits)) {
    return digits;
  }

  // 250788123456
  if (/^2507\d{8}$/.test(digits)) {
    return `+${digits}`;
  }

  // 0788123456 — the way a number is written locally.
  if (/^07\d{8}$/.test(digits)) {
    return `+250${digits.slice(1)}`;
  }

  // 788123456
  if (/^7\d{8}$/.test(digits)) {
    return `+250${digits}`;
  }

  return null;
}
