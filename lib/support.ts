// Pure, and without the "@/" alias: the unit tests and
// `prisma/verify-support.mts` load this under plain node, and the chat's
// client components import it too.

/**
 * Support (2026-12-14): a school user's chat with the System Monitors.
 *
 * One chat per user per school. Messages disappear after 7 days, and nothing
 * about a chat's standing is stored: whether it waits for an answer follows
 * from its messages.
 */

export const SUPPORT_RETENTION_DAYS = 7;
/** An unanswered chat waiting this long is marked: its messages go soon. */
export const SUPPORT_LATE_DAYS = 5;
export const SUPPORT_MAX_LENGTH = 2000;
/** How often an open chat, and the badge, ask for anything new. */
export const SUPPORT_POLL_MS = 30_000;
/** A school user may send this many messages in the window. Monitors are not limited. */
export const SUPPORT_SEND_LIMIT = 30;
export const SUPPORT_SEND_WINDOW_MS = 10 * 60_000;
/** The most messages a chat shows, the latest ones. */
export const SUPPORT_THREAD_LIMIT = 500;

/** How long a message waits before its other side is emailed about it. */
export const SUPPORT_EMAIL_AFTER_MS = 5 * 60_000;

/** Images in one message. */
export const SUPPORT_MAX_IMAGES = 3;
/**
 * The most one image may weigh once the browser has shrunk it: three of them
 * and the text stay under the Server Action body limit (3 MB).
 */
export const SUPPORT_IMAGE_MAX_BYTES = 900 * 1024;
/** The longest side the browser shrinks to: a phone screenshot stays readable. */
export const SUPPORT_IMAGE_MAX_DIMENSION = 2000;
/** The longest side of the small copy shown in the chat. */
export const SUPPORT_IMAGE_SMALL = 480;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Messages sent at or before this moment have disappeared. */
export function supportCutoff(now: Date = new Date()) {
  return new Date(now.getTime() - SUPPORT_RETENTION_DAYS * DAY_MS);
}

/** One message as the chat shows it. Times are ISO strings: it crosses JSON. */
export type SupportMessageView = {
  id: string;
  body: string;
  fromMonitor: boolean;
  senderName: string;
  createdAt: string;
  /** The page it was sent from; given to monitors only. */
  pagePath: string | null;
  /** Their ids, in order; the bytes come from the chat's image route. */
  images: string[];
};

export type SupportThread = {
  messages: SupportMessageView[];
  /** The latest message the other side has seen, for "Seen". */
  otherReadUpTo: string | null;
  /** How many of the other side's messages this side has not seen. */
  unread: number;
};

export type SupportSendResult =
  | { ok: true; message: SupportMessageView }
  | { ok: false; error: string };

/** What the inbox shows for a message: its words, or how many images it is. */
export function messagePreview(body: string, imageCount: number) {
  return body || (imageCount === 1 ? "1 image" : `${imageCount} images`);
}

type Timed = { fromMonitor: boolean; createdAt: Date };

/**
 * Where a chat stands for the monitors, from its messages of the last 7 days.
 * It waits while the user has written anything after both the latest reply and
 * the message it was last marked done up to.
 */
export function chatStanding(
  messages: readonly Timed[],
  { doneUpTo, monitorsReadUpTo }: { doneUpTo: Date | null; monitorsReadUpTo: Date | null },
): { waitingSince: Date | null; unread: number } {
  let answeredUpTo = doneUpTo?.getTime() ?? 0;

  for (const message of messages) {
    if (message.fromMonitor) answeredUpTo = Math.max(answeredUpTo, message.createdAt.getTime());
  }

  const readUpTo = monitorsReadUpTo?.getTime() ?? 0;
  let since: number | null = null;
  let unread = 0;

  for (const { fromMonitor, createdAt } of messages) {
    if (fromMonitor) continue;

    const at = createdAt.getTime();
    if (at > readUpTo) unread += 1;
    if (at > answeredUpTo && (since === null || at < since)) since = at;
  }

  return { waitingSince: since === null ? null : new Date(since), unread };
}

/** When the oldest reply the user has not seen was sent, or null when they have seen all. */
export function unseenReplySince(
  messages: readonly Timed[],
  userReadUpTo: Date | null,
): Date | null {
  const times = messages
    .filter((message) => message.fromMonitor)
    .map((message) => message.createdAt.getTime())
    .filter((at) => at > (userReadUpTo?.getTime() ?? 0));

  return times.length > 0 ? new Date(Math.min(...times)) : null;
}

/**
 * Whether to email about a wait that began at `since`: after 5 minutes, and
 * once. A wait already emailed about began at or before `emailedUpTo`, and
 * more messages do not begin a new one.
 */
export function emailDue(since: Date | null, emailedUpTo: Date | null, now: Date = new Date()) {
  return (
    since !== null &&
    now.getTime() - since.getTime() >= SUPPORT_EMAIL_AFTER_MS &&
    since.getTime() > (emailedUpTo?.getTime() ?? 0)
  );
}

/** Waiting so long that the oldest unanswered message disappears within 2 days. */
export function isLate(waitingSince: Date, now: Date = new Date()) {
  return now.getTime() - waitingSince.getTime() >= SUPPORT_LATE_DAYS * DAY_MS;
}

/** Waiting chats first, the longest wait at the top; then the latest message. */
export function byInboxOrder(
  a: { waitingSince: Date | null; latestAt: Date },
  b: { waitingSince: Date | null; latestAt: Date },
) {
  if (a.waitingSince && b.waitingSince) return a.waitingSince.getTime() - b.waitingSince.getTime();
  if (a.waitingSince) return -1;
  if (b.waitingSince) return 1;
  return b.latestAt.getTime() - a.latestAt.getTime();
}

/**
 * The page a message was sent from, as the browser named it: kept only when it
 * is a plain path inside that school, so a monitor's "Open page" can never
 * lead anywhere else. Never the query string, which can hold a name searched.
 */
export function cleanPagePath(schoolId: string, value: unknown): string | null {
  if (typeof value !== "string" || value.length > 300) return null;

  const base = `/schools/${schoolId}`;
  if (value !== base && !value.startsWith(`${base}/`)) return null;

  return /^[A-Za-z0-9/_-]+$/.test(value) && !value.includes("//") ? value : null;
}
