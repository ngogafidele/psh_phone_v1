import type { EmailProvider } from "./provider.ts";
import { createResendProvider } from "./resend.ts";

/**
 * Which driver sends account-link emails.
 *
 * Resend once RESEND_API_KEY and EMAIL_FROM are set. Without them, in
 * development the email is printed to the terminal and reported as sent, so
 * the flow can be tried without sending anything. In production it is
 * reported as *not* sent — unlike SMS, which logs silently — because the
 * email carries a link that must not land in server logs, and because "not
 * sent" puts the link on screen to copy, which is what a missing key needs.
 */

function createLogProvider(): EmailProvider {
  return {
    name: "log",
    async send({ to, subject, text, idempotencyKey }) {
      console.info(`[email:log] to=${to} subject=${JSON.stringify(subject)}\n${text}`);
      return { ok: true, providerMessageId: `log-${idempotencyKey}` };
    },
  };
}

function createUnconfiguredProvider(): EmailProvider {
  return {
    name: "unconfigured",
    async send() {
      return { ok: false, error: "Email is not set up on this server (RESEND_API_KEY, EMAIL_FROM)." };
    },
  };
}

export function isEmailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export function getEmailProvider(): EmailProvider {
  if (isEmailConfigured()) {
    return createResendProvider(process.env.RESEND_API_KEY!, process.env.EMAIL_FROM!);
  }

  return process.env.NODE_ENV === "production" ? createUnconfiguredProvider() : createLogProvider();
}
