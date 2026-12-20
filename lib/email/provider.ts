/**
 * The email provider boundary, shaped like the SMS one (lib/messaging).
 *
 * It never throws: a provider that is down, slow or misconfigured is an
 * ordinary outcome, recorded against the email, and the link is still there
 * to copy.
 */

export type EmailRequest = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Sent as Resend's Idempotency-Key, so a retried request is not a second email. */
  idempotencyKey: string;
};

export type EmailResult =
  | { ok: true; providerMessageId: string }
  | { ok: false; error: string };

export type EmailProvider = {
  /** Identifies the driver in logs. */
  readonly name: string;
  send(request: EmailRequest): Promise<EmailResult>;
};
