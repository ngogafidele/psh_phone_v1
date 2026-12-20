import type { EmailProvider, EmailResult } from "./provider.ts";

/**
 * Resend, over plain fetch — no SDK, one endpoint.
 *
 * `from` is EMAIL_FROM ("Prime School Hub <info@primeschoolhub.com>"), on the
 * domain verified in Resend; the key is sending-only. Click and open tracking
 * are off on the domain, so the link in an email is exactly the link issued.
 */

const ENDPOINT = "https://api.resend.com/emails";
const TIMEOUT_MS = 15_000;

export function createResendProvider(apiKey: string, from: string): EmailProvider {
  return {
    name: "resend",
    async send({ to, subject, text, html, idempotencyKey }): Promise<EmailResult> {
      try {
        const response = await fetch(ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({ from, to: [to], subject, text, html }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const body = (await response.json().catch(() => null)) as
          | { id?: unknown; message?: unknown; name?: unknown }
          | null;

        if (response.ok && typeof body?.id === "string") {
          return { ok: true, providerMessageId: body.id };
        }

        const detail = typeof body?.message === "string" ? body.message : `HTTP ${response.status}`;
        return { ok: false, error: `Resend refused it: ${detail}` };
      } catch (error) {
        const timedOut = error instanceof DOMException && error.name === "TimeoutError";
        return {
          ok: false,
          error: timedOut ? "Resend did not answer in time." : "Resend could not be reached.",
        };
      }
    },
  };
}
