import { APP_NAME, COMPANY_NAME } from "../constants.ts";
import type { AccountLinkPurpose } from "../generated/prisma/enums.ts";

/**
 * The app's emails: English only, sent from an address nobody reads
 * (decisions, 2026-10-20). Plain text first, and a simple HTML version with
 * the same words. Every value from an account is escaped in the HTML.
 */

export type AccountLinkEmailInput = {
  purpose: AccountLinkPurpose;
  name: string;
  url: string;
  expiresAt: Date;
  /** Where the account opens: a school's name, or "as a System Monitor". */
  context: string | null;
};

export type ComposedEmail = { subject: string; text: string; html: string };

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** Kigali time, as everything else is shown: "23 Oct 2026, 16:39". */
export function formatExpiry(value: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Kigali",
  }).format(value);
}

export function composeAccountLinkEmail(input: AccountLinkEmailInput): ComposedEmail {
  const setup = input.purpose === "SETUP";
  const subject = setup
    ? `Set up your ${APP_NAME} account`
    : `Reset your ${APP_NAME} password`;
  const where = input.context ? ` ${input.context.startsWith("as ") ? "" : "at "}${input.context}` : "";
  const intro = setup
    ? `An account has been created for you on ${APP_NAME}${where}. You will sign in with this email address. Open this link to choose your password:`
    : `Your ${APP_NAME} password has been reset. Open this link to choose a new one:`;
  const expiry = `The link works once and expires on ${formatExpiry(input.expiresAt)} (Kigali time). If it has expired, ask whoever gave you access for a new one.`;
  const noReply = "Please do not reply to this email; replies are not read. If you were not expecting it, you can ignore it.";
  const button = setup ? "Set up my account" : "Choose a new password";

  const { text, html } = composeBody({ name: input.name, intro, url: input.url, button, notes: [expiry, noReply] });

  return { subject, text, html };
}

/** The shape every email shares: a greeting, what happened, one link, then notes. */
function composeBody(input: {
  name: string;
  intro: string;
  /** Lines under the intro. */
  list?: string[];
  url: string;
  button: string;
  /** The second is printed smaller. */
  notes: [string] | [string, string];
}): { text: string; html: string } {
  const { name, intro, list = [], button, notes } = input;
  const text = [
    `Hello ${name},`,
    "",
    intro,
    "",
    ...(list.length > 0 ? [...list.map((line) => `- ${line}`), ""] : []),
    input.url,
    "",
    ...notes.flatMap((note) => [note, ""]),
    `${APP_NAME}`,
    `${COMPANY_NAME}`,
  ].join("\n");

  const url = escapeHtml(input.url);
  const [first, second] = notes.length === 2 ? notes : [null, notes[0]];
  const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;padding:32px">
<tr><td>
<p style="margin:0 0 16px;font-size:16px">Hello ${escapeHtml(name)},</p>
<p style="margin:0 0 24px;font-size:16px;line-height:1.5">${escapeHtml(intro)}</p>${list.length > 0 ? `
<ul style="margin:0 0 24px;padding-left:20px;font-size:15px;line-height:1.6">${list.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>` : ""}
<p style="margin:0 0 24px"><a href="${url}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px">${escapeHtml(button)}</a></p>
<p style="margin:0 0 8px;font-size:13px;color:#475569">Or copy this address into your browser:</p>
<p style="margin:0 0 24px;font-size:13px;word-break:break-all"><a href="${url}" style="color:#2563eb">${url}</a></p>
${first === null ? "" : `<p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#334155">${escapeHtml(first)}</p>
`}<p style="margin:0 0 24px;font-size:13px;line-height:1.5;color:#475569">${escapeHtml(second)}</p>
<p style="margin:0;font-size:13px;color:#475569">${escapeHtml(APP_NAME)}<br>${escapeHtml(COMPANY_NAME)}</p>
</td></tr></table>
</td></tr></table>
</body></html>`;

  return { text, html };
}

/*
 * Support chat emails (2026-12-14). They say that something waits, never what
 * was written: a chat can name students, and an inbox is not the app.
 */

const SUPPORT_NO_REPLY =
  "Please do not reply to this email; replies are not read. Answer in the app instead.";

/** To a System Monitor: who has waited for an answer, the longest first. */
export function composeSupportWaitingEmail(input: {
  name: string;
  url: string;
  waiting: { userName: string; schoolName: string; since: Date }[];
}): ComposedEmail {
  const { length } = input.waiting;

  return {
    subject: `Support: ${length === 1 ? "someone is" : `${length} people are`} waiting for an answer`,
    ...composeBody({
      name: input.name,
      intro: `${length === 1 ? "This person has" : "These people have"} written in Support on ${APP_NAME} and nobody has answered yet:`,
      list: input.waiting.map(
        ({ userName, schoolName, since }) =>
          `${userName}, ${schoolName} (since ${formatExpiry(since)}, Kigali time)`,
      ),
      url: input.url,
      button: "Open Support",
      notes: [SUPPORT_NO_REPLY],
    }),
  };
}

/** To a school user: a reply they have not seen. */
export function composeSupportReplyEmail(input: {
  name: string;
  schoolName: string;
  url: string;
}): ComposedEmail {
  return {
    subject: `You have a reply from ${APP_NAME} Support`,
    ...composeBody({
      name: input.name,
      intro: `A System Monitor has answered your Support message at ${input.schoolName}. Sign in, then press Support at the top of the page to read it:`,
      url: input.url,
      button: `Open ${APP_NAME}`,
      notes: [
        "Messages in Support disappear 7 days after they are sent.",
        SUPPORT_NO_REPLY,
      ],
    }),
  };
}
