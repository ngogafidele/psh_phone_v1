// Relative imports, and the database client and email provider passed in, so
// that `prisma/verify-support.mts` runs this under plain node and sends nothing.
import { createHash } from "node:crypto";

import { SUPPORT_ALERT_EMAIL } from "./constants.ts";
import type { EmailProvider } from "./email/provider.ts";
import {
  composeSupportReplyEmail,
  composeSupportWaitingEmail,
  type ComposedEmail,
} from "./email/templates.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { SystemRole } from "./generated/prisma/enums.ts";
import { supportCleanupEnabled } from "./support-cleanup.ts";
import { liveMessagesWhere } from "./support-store.ts";
import { chatStanding, emailDue, SUPPORT_EMAIL_AFTER_MS, unseenReplySince } from "./support.ts";

/**
 * Emails about support messages left waiting (2026-12-14): to one address for
 * the System Monitors (`SUPPORT_ALERT_EMAIL`) when a user has waited 5 minutes
 * for an answer, and to the user when a reply has gone unseen for 5 minutes. Once per wait, and never with what
 * was written.
 *
 * The chat is marked as emailed before the send, so two servers, or a run that
 * overlaps another, never email twice. If no email could be sent the mark is
 * taken back and tried again later, a few times.
 *
 * Not on a timer (2026-12-15): a round runs when the server starts, 5 minutes
 * after that (for messages saved just before a restart), and 5 minutes after
 * each message this server saves (`expectSupportAlert`), so the database can
 * scale to zero while nobody writes. A message saved by another server with
 * this database is found by that server's round, or this one's next.
 */

/** A little after a message becomes due, so the round finds it due. */
const AFTER_MESSAGE_MS = SUPPORT_EMAIL_AFTER_MS + 10_000;
/** Due times this close together are one round. */
const BATCH_MS = 30_000;
/** After a failure: ten minutes apart, so a broken address or an outage is not hammered. */
export const RETRY_AFTER_MS = 10 * 60_000;
export const MAX_TRIES = 5;

/**
 * A production server with email set up. Only with an https address: the same
 * build started on someone's own computer would otherwise email real people
 * links to localhost. `SUPPORT_EMAILS=off` switches it off.
 */
export function supportAlertsEnabled(env: Record<string, string | undefined>) {
  return (
    supportCleanupEnabled(env) &&
    env.SUPPORT_EMAILS !== "off" &&
    Boolean(env.RESEND_API_KEY && env.EMAIL_FROM) &&
    (env.NEXTAUTH_URL ?? "").startsWith("https://")
  );
}

/** Failed sends, by chat and side. In memory: a restart may try again sooner. */
export type AlertFailures = Map<string, { tries: number; notBefore: number }>;

type Column = "monitorsEmailedUpTo" | "userEmailedUpTo";
type Due = { chatId: string; since: Date; from: Date | null; upTo: Date };

const failureKey = (column: Column, chatId: string) => `${column}:${chatId}`;

/** One round of both emails. Returns how many emails were sent and failed. */
export async function sendSupportAlerts(
  db: PrismaClient,
  provider: EmailProvider,
  baseUrl: string,
  {
    failures = new Map(),
    now = new Date(),
    pauseMs = 500,
    schoolId,
    monitorsTo = SUPPORT_ALERT_EMAIL,
  }: {
    failures?: AlertFailures;
    now?: Date;
    /** Between emails, for the provider's limit on requests a second. */
    pauseMs?: number;
    /** One school's chats only: the checks run beside real ones. */
    schoolId?: string;
    /** Where the monitors' email goes. */
    monitorsTo?: string;
  } = {},
): Promise<{ sent: number; failed: number }> {
  const live = liveMessagesWhere(now);
  const chats = await db.supportChat.findMany({
    where: {
      schoolId,
      messages: {
        some: {
          AND: [live, { createdAt: { lte: new Date(now.getTime() - SUPPORT_EMAIL_AFTER_MS) } }],
        },
      },
    },
    select: {
      id: true,
      doneUpTo: true,
      monitorsReadUpTo: true,
      userReadUpTo: true,
      monitorsEmailedUpTo: true,
      userEmailedUpTo: true,
      school: { select: { id: true, name: true } },
      user: {
        select: {
          name: true,
          email: true,
          isActive: true,
          systemRole: true,
          memberships: { where: { isActive: true }, select: { schoolId: true } },
        },
      },
      messages: {
        where: live,
        orderBy: { createdAt: "desc" },
        select: { fromMonitor: true, createdAt: true },
      },
    },
  });

  const total = { sent: 0, failed: 0 };

  const send = async (to: string, email: ComposedEmail) => {
    if (total.sent + total.failed > 0) await new Promise((done) => setTimeout(done, pauseMs));

    // The same email tried again after a lost answer is not a second email.
    const idempotencyKey = `support-${createHash("sha256").update(`${to}\n${email.text}`).digest("hex")}`;
    const result = await provider.send({ to, ...email, idempotencyKey });

    if (result.ok) total.sent += 1;
    else {
      total.failed += 1;
      console.error(`[support:email] not sent: ${result.error}`);
    }

    return result.ok;
  };

  const dueFor = (chat: (typeof chats)[number], column: Column): Due | null => {
    const fromMonitor = column === "userEmailedUpTo";
    const since = fromMonitor
      ? unseenReplySince(chat.messages, chat.userReadUpTo)
      : chatStanding(chat.messages, chat).waitingSince;
    const failure = failures.get(failureKey(column, chat.id));

    if (!since || !emailDue(since, chat[column], now)) return null;
    if (failure && failure.notBefore > now.getTime()) return null;

    const upTo = chat.messages.find((message) => message.fromMonitor === fromMonitor)!.createdAt;
    return { chatId: chat.id, since, from: chat[column], upTo };
  };

  const claim = async (column: Column, due: Due) =>
    (
      await db.supportChat.updateMany({
        where: { id: due.chatId, [column]: due.from },
        data: { [column]: due.upTo },
      })
    ).count === 1;

  const settle = async (column: Column, due: Due, ok: boolean) => {
    const key = failureKey(column, due.chatId);
    const tries = (failures.get(key)?.tries ?? 0) + 1;

    // Given up on: the mark stays, and the message still waits in the app.
    if (ok || tries >= MAX_TRIES) {
      failures.delete(key);
      return;
    }

    failures.set(key, { tries, notBefore: now.getTime() + RETRY_AFTER_MS });
    await db.supportChat.updateMany({
      where: { id: due.chatId, [column]: due.upTo },
      data: { [column]: due.from },
    });
  };

  // The monitors: one email for everyone waiting, not one per chat.
  const waiting = chats
    .flatMap((chat) => {
      const due = dueFor(chat, "monitorsEmailedUpTo");
      return due ? [{ due, userName: chat.user.name, schoolName: chat.school.name }] : [];
    })
    .sort((a, b) => a.due.since.getTime() - b.due.since.getTime());

  const claimed: typeof waiting = [];

  for (const entry of waiting) {
    if (await claim("monitorsEmailedUpTo", entry.due)) claimed.push(entry);
  }

  if (claimed.length > 0) {
    const url = new URL("/system/support", baseUrl);
    if (claimed.length === 1) url.searchParams.set("chat", claimed[0]!.due.chatId);

    const ok = await send(
      monitorsTo,
      composeSupportWaitingEmail({
        name: "System Monitor",
        url: url.toString(),
        waiting: claimed.map(({ due, ...who }) => ({ ...who, since: due.since })),
      }),
    );

    for (const { due } of claimed) await settle("monitorsEmailedUpTo", due, ok);
  }

  // The users: only someone who can still sign in there, and has an email.
  for (const chat of chats) {
    const { user, school } = chat;
    const canRead =
      user.isActive &&
      user.systemRole !== SystemRole.SYSTEM_MONITOR &&
      user.memberships.some((membership) => membership.schoolId === school.id);

    if (!canRead || !user.email) continue;

    const due = dueFor(chat, "userEmailedUpTo");
    if (!due || !(await claim("userEmailedUpTo", due))) continue;

    const ok = await send(
      user.email,
      composeSupportReplyEmail({
        name: user.name,
        schoolName: school.name,
        url: new URL(`/schools/${school.id}`, baseUrl).toString(),
      }),
    );
    await settle("userEmailedUpTo", due, ok);
  }

  return total;
}

export type WakeClock = {
  now: () => number;
  setTimer: (run: () => void, ms: number) => unknown;
  clearTimer: (timer: unknown) => void;
};

const realClock: WakeClock = {
  now: Date.now,
  setTimer: (run, ms) => {
    const timer = setTimeout(run, ms);
    timer.unref?.();
    return timer;
  },
  clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
};

/**
 * Runs `round` at each time added, one timer for the earliest, rounds never
 * overlapping. Times within `BATCH_MS` of a round are served by it. A round
 * returns any later times it wants (retries after a failed send).
 */
export function createWakeQueue(round: () => Promise<number[]>, clock: WakeClock = realClock) {
  const times: number[] = [];
  let timer: unknown = null;
  let timerAt: number | null = null;
  let running = false;

  function arm() {
    if (running || times.length === 0) return;
    const earliest = Math.min(...times);
    if (timerAt === earliest) return;
    if (timer !== null) clock.clearTimer(timer);
    timerAt = earliest;
    timer = clock.setTimer(fire, Math.max(0, earliest - clock.now()));
  }

  async function fire() {
    timer = null;
    timerAt = null;
    running = true;
    const horizon = clock.now() + BATCH_MS;
    for (let i = times.length - 1; i >= 0; i--) if (times[i]! <= horizon) times.splice(i, 1);

    try {
      times.push(...(await round()));
    } catch (error) {
      console.error("[support:email] failed", error);
    } finally {
      running = false;
      arm();
    }
  }

  return {
    add(at: number) {
      times.push(at);
      arm();
    },
    /** Times still waiting, for the tests. */
    pending: () => [...times].sort((a, b) => a - b),
  };
}

type AlertScope = { __supportAlerts?: ReturnType<typeof createWakeQueue> };

export function startSupportAlerts(db: PrismaClient, provider: EmailProvider, baseUrl: string) {
  // On `globalThis`, as the delivery sweep does: one queue per server.
  const scope = globalThis as AlertScope;

  if (scope.__supportAlerts) return;

  const failures: AlertFailures = new Map();
  const queue = createWakeQueue(async () => {
    const { sent } = await sendSupportAlerts(db, provider, baseUrl, { failures });
    if (sent > 0) console.info(`[support:email] sent ${sent}`);
    // Only retries still ahead: one whose time passed is due no longer (read,
    // or answered), and would otherwise call for a round straight away.
    const now = Date.now();
    return [...failures.values()].map((failure) => failure.notBefore).filter((at) => at > now);
  });

  scope.__supportAlerts = queue;
  const now = Date.now();
  queue.add(now);
  queue.add(now + AFTER_MESSAGE_MS);
}

/**
 * Called after a message is saved: a round 5 minutes later, when an email
 * about it may be due. Does nothing where the emails are not running.
 */
export function expectSupportAlert() {
  (globalThis as AlertScope).__supportAlerts?.add(Date.now() + AFTER_MESSAGE_MS);
}
