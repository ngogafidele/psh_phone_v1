// Relative rather than the "@/" alias so this pure module can also be imported
// by the verification scripts, which run under plain node without the
// bundler's path mapping.
import { DISCIPLINE_STARTING_POINTS } from "../constants.ts";

/**
 * The text a guardian receives.
 *
 * Kept free of Prisma so the wording can be exercised directly — the length
 * rule below is the whole reason it is worth testing, and a database round
 * trip has nothing to do with it.
 *
 * One SMS segment is 160 GSM-7 characters, and a longer message is silently
 * split and billed per part. School names and Rwandan given names are long
 * enough that this happens easily, so the body is trimmed to fit rather than
 * left to surprise someone on the invoice.
 *
 * Length alone is not enough: a single character outside the GSM-7 alphabet
 * (a typographic "…" or "’", many accented letters) switches the whole message
 * to UCS-2, where a segment holds only 70. So the text is folded into GSM-7
 * first, and measured in GSM-7 units.
 */

export const SMS_MAX_LENGTH = 160;

// The GSM 03.38 default alphabet, less the escape and control characters.
const GSM7_BASIC = new Set(
  "@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?" +
    "¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà\n\r",
);

// Sent as an escape plus the character: two units each.
const GSM7_EXTENDED = new Set("^{}\\[~]|€");

// Typography that people paste in, and its plain equivalent.
const FOLDS: Record<string, string> = {
  "‘": "'",
  "’": "'",
  "‚": "'",
  "“": '"',
  "”": '"',
  "„": '"',
  "–": "-",
  "—": "-",
  "…": "...",
  " ": " ",
};

/** GSM-7 units, or null when the text is not GSM-7 at all. */
export function gsm7Length(text: string): number | null {
  let units = 0;

  for (const char of text) {
    if (GSM7_BASIC.has(char)) units += 1;
    else if (GSM7_EXTENDED.has(char)) units += 2;
    else return null;
  }

  return units;
}

/**
 * Rewrites text into the GSM-7 alphabet: typography to its plain form, then
 * accents stripped from letters GSM-7 lacks ("ê" to "e"), then anything left
 * over to "?". Lossy by design — a slightly plainer name costs less than a
 * message billed three times.
 */
export function toGsm7(text: string): string {
  let out = "";

  for (const char of text) {
    if (GSM7_BASIC.has(char) || GSM7_EXTENDED.has(char)) {
      out += char;
      continue;
    }

    const folded = FOLDS[char];

    if (folded !== undefined) {
      out += folded;
      continue;
    }

    const bare = char.normalize("NFD").replace(/\p{M}/gu, "");
    out += bare.length > 0 && gsm7Length(bare) !== null ? bare : "?";
  }

  return out;
}

/** Cuts GSM-7 text to fit `max` units, ending "..." when anything was cut. */
function truncateGsm7(text: string, max: number): string {
  if ((gsm7Length(text) ?? Infinity) <= max) {
    return text;
  }

  const ellipsis = "...";
  let out = "";
  let units = 0;

  for (const char of text) {
    const width = GSM7_EXTENDED.has(char) ? 2 : 1;

    if (units + width > max - ellipsis.length) break;

    out += char;
    units += width;
  }

  return `${out.trimEnd()}${ellipsis}`;
}

/**
 * The last line of every SMS to parents (2026-10-30, asked for by the user):
 * the number of whoever sent it, or a school administrator's when they have
 * none (`getContactPhone`), so a parent always has someone to call back.
 */
export function contactFooter(phone: string | null): string | null {
  return phone ? toGsm7(`Tel: ${phone}`) : null;
}

function withFooter(body: string, footer: string | null, max = SMS_MAX_LENGTH): string {
  if (!footer) {
    return truncateGsm7(body, max);
  }

  const text = `${body}\n${footer}`;

  if ((gsm7Length(text) ?? Infinity) <= max) {
    return text;
  }

  const footerLength = gsm7Length(`\n${footer}`) ?? Infinity;

  return `${truncateGsm7(body, max - footerLength)}\n${footer}`;
}

export type GuardianNoticeInput = {
  schoolName: string;
  contactPhone: string | null;
  studentName: string;
  violationName: string;
  pointsDeducted: number;
  currentPoints: number;
  occurredOn: string;
  /**
   * Sent after the record was edited (2026-10-27): "Ubutumwa bwakosowe"
   * ("corrected message") leads, so a parent reads it as replacing the
   * earlier text, not as a second violation.
   */
  corrected?: boolean;
};

/**
 * Tells a guardian about a violation, in one SMS. A corrected one (after an
 * edit) may take two (decided with the user 2026-10-27): its marker leaves
 * no room in one for the points, which are what it corrects. Charged by
 * parts, as every SMS is.
 */
export function composeGuardianNotice(input: GuardianNoticeInput): string {
  const body = toGsm7(
    `${input.schoolName}: ${input.corrected ? "Ubutumwa bwakosowe. " : ""}` +
      `Umunyeshuri ${input.studentName} yandikiwe ikosa: ` +
      `${input.violationName}, ku wa ${input.occurredOn}. ` +
      `Amanota yagabanyijwe: ${input.pointsDeducted}; asigaje ` +
      `${input.currentPoints}/${DISCIPLINE_STARTING_POINTS}.`,
  );
  const footer = contactFooter(input.contactPhone);

  return withFooter(body, footer, input.corrected ? 2 * SMS_PART_LENGTH : SMS_MAX_LENGTH);
}

export type PermissionNoticeInput = {
  schoolName: string;
  contactPhone: string | null;
  studentName: string;
  destination: string;
  reason: string;
  /** Already formatted in Kigali time, e.g. "5 Oct 14:30". */
  departsAt: string;
  returnsBy: string;
};

/**
 * Tells a guardian their child was allowed to leave the school. One SMS, like
 * the discipline notice. The reason comes last, so when the text is too long
 * the cut falls on the reason and the where and the when survive — they are
 * what a parent most needs. The school name is dropped before anything is cut.
 */
export function composePermissionNotice(input: PermissionNoticeInput): string {
  const body = toGsm7(
    `${input.schoolName}: ${input.studentName} yahawe uruhushya ` +
      `${input.departsAt}, agiye ${input.destination}. Agaruke ` +
      `${input.returnsBy}. Kuko: ${input.reason}`,
  );
  const footer = contactFooter(input.contactPhone);

  return withFooter(body, footer);
}

/** GSM-7 units per part once a message is split: the header takes seven. */
/**
 * Dates in a text are numbers only (2026-11-28, asked for by the user), day
 * first, with the year: "05/10/2026". `smsDate` is for a calendar day the app
 * stores as UTC midnight (a violation's date, a decision's dates), so it is
 * read in UTC; `smsDateTime` is for a moment (a permission's times, a link's
 * expiry), read in Kigali time: "05/10/2026 14:30".
 */
const SMS_DATE_UTC = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

export function smsDate(value: Date): string {
  return SMS_DATE_UTC.format(value);
}

const SMS_DATE_TIME_KIGALI = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Africa/Kigali",
});

export function smsDateTime(value: Date): string {
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    SMS_DATE_TIME_KIGALI.formatToParts(value).find((entry) => entry.type === type)?.value ?? "";

  return `${part("day")}/${part("month")}/${part("year")} ${part("hour")}:${part("minute")}`;
}

export type DecisionNoticeInput = {
  schoolName: string;
  contactPhone: string | null;
  studentName: string;
  decisionName: string;
  /** Formatted already, e.g. "03/12/2026" (`smsDate`); both or neither. */
  startsOn: string | null;
  endsOn: string | null;
  /** The term score the decision was taken at. */
  points: number;
};

/**
 * Tells a guardian about a decision (2026-11-28). One SMS, like the
 * violation notice: the student and the decision first, then its dates, the
 * points last. When the points do not fit, their sentence is left out whole
 * rather than cut in the middle; only a text too long even without them is
 * cut. The notes are never sent; they are the school's own.
 */
export function composeDecisionNotice(input: DecisionNoticeInput): string {
  const dates =
    input.startsOn && input.endsOn ? `, kuva ${input.startsOn} kugeza ${input.endsOn}` : "";
  const decision = toGsm7(
    `${input.schoolName}: Umunyeshuri ${input.studentName} yafatiwe icyemezo: ` +
      `${input.decisionName}${dates}.`,
  );
  const withPoints = toGsm7(
    `${decision} Amanota asigaje: ${input.points}/${DISCIPLINE_STARTING_POINTS}.`,
  );
  const footer = contactFooter(input.contactPhone);
  const whole = footer ? `${withPoints}\n${footer}` : withPoints;

  return (gsm7Length(whole) ?? Infinity) <= SMS_MAX_LENGTH
    ? whole
    : withFooter(decision, footer);
}

export const SMS_PART_LENGTH = 153;

/**
 * How many SMS a text is billed as — 0 for empty, null when it is not GSM-7.
 * Run it on folded text (`toGsm7`), which is what is actually sent.
 */
export function smsSegments(text: string): number | null {
  const units = gsm7Length(text);

  if (units === null) return null;
  if (units === 0) return 0;

  return units <= SMS_MAX_LENGTH ? 1 : Math.ceil(units / SMS_PART_LENGTH);
}

/**
 * The most parts a broadcast may run to. Every part is billed per guardian,
 * so a message to 400 parents at three parts is 1,200 SMS on the invoice.
 */
export const BROADCAST_MAX_SEGMENTS = 3;

/**
 * A school's own message, as it will be sent: folded into GSM-7, trimmed, and
 * with Windows line endings made single — "\r\n" is two units, "\n" is one —
 * then the sender's number as its last line (`contactFooter`).
 *
 * Unlike the guardian notice nothing is cut to fit: this is someone's own
 * wording, so a message that is too long, number included, is refused and
 * they shorten it. An empty message stays empty, with no number.
 */
export function composeBroadcast(raw: string, contactPhone: string | null = null): string {
  const text = toGsm7(raw.replace(/\r\n?/g, "\n").trim());
  const footer = contactFooter(contactPhone);

  return text && footer ? `${text}\n${footer}` : text;
}

/**
 * A text split into what an administrator may edit and its `Tel:` line
 * (2026-10-30), which is never edited: the server adds it again.
 */
export function splitContactLine(text: string): { words: string; contactLine: string | null } {
  const match = /\n(Tel: [^\n]*)$/.exec(text);

  return match
    ? { words: text.slice(0, match.index), contactLine: match[1] }
    : { words: text, contactLine: null };
}

/**
 * An administrator's own wording for a discipline or permission text
 * (2026-10-30): composed as a broadcast is — folded, trimmed, the sender's
 * number as the last line — and held to the same 3-SMS limit, never cut.
 */
export function composeEditedNotice(
  raw: string,
  contactPhone: string | null,
): { ok: true; body: string } | { ok: false; error: string } {
  const body = composeBroadcast(raw, contactPhone);

  if (body.length === 0) {
    return { ok: false, error: "Write the text, or untick Text Parent 1." };
  }

  if ((smsSegments(body) ?? Infinity) > BROADCAST_MAX_SEGMENTS) {
    return { ok: false, error: `Keep the text to ${BROADCAST_MAX_SEGMENTS} SMS or fewer.` };
  }

  return { ok: true, body };
}

/**
 * An account link by SMS, for someone with only a phone (2026-10-20). English,
 * like the account-link email, and always **one SMS** (a decision): the
 * school's wallet pays per part. The full wording fits with the production
 * link (`https://primeschoolhub.com/set-password/` + 43); a longer address
 * drops words, never the link, until it fits. The school's name is left out.
 *
 * Returns the text to send, and the text to keep: the same with the link
 * masked, because the link must never sit in the database readably.
 */
export function composeAccountLinkSms(input: {
  purpose: "SETUP" | "RESET";
  url: string;
  expiresAt: Date;
}): { body: string; storedBody: string } {
  const setup = input.purpose === "SETUP";
  const until = smsDateTime(input.expiresAt);

  // Longest first; the first that is one SMS is used.
  const wordings = [
    (link: string) =>
      `Prime School Hub ${setup ? "account setup" : "password reset"}: ${link} Valid to ${until}. Do not share.`,
    (link: string) =>
      `Prime School Hub ${setup ? "setup" : "reset"}: ${link} Valid to ${until}.`,
    (link: string) => `${setup ? "Set up" : "Reset"}: ${link}`,
  ];
  const wording =
    wordings.find((compose) => smsSegments(toGsm7(compose(input.url))) === 1) ??
    wordings[wordings.length - 1];
  const masked = input.url.replace(/[A-Za-z0-9_-]{43}$/, "[link]");

  return { body: toGsm7(wording(input.url)), storedBody: toGsm7(wording(masked)) };
}
