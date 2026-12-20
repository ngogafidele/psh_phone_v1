// Relative imports, and the database client and the check passed in:
// `prisma/verify-delivery-sweep.mts` and the unit tests run this under plain
// node. `instrumentation.ts` starts it with the real ones.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { SmsProviderKind, SmsStatus } from "../generated/prisma/enums.ts";

/**
 * The automatic delivery check (2026-10-30, asked for by the user): messages a
 * provider accepted are asked about exactly as pressing Check asks
 * (`checkSmsDelivery`). A Delivered or Failed answer settles it; anything else
 * leaves it SENT, and Check still works.
 *
 * SwiftQom messages are asked about once, a minute after sending. "Once" is
 * `statusCheckedAt IS NULL`: any check, automatic or pressed, sets it, so a
 * message someone already checked is never asked about again here.
 *
 * Pindo messages (2026-11-03) normally settle through its delivery-report
 * webhook within minutes, so this is only the fallback for a missed report:
 * first asked ten minutes after sending, then again an hour after the last
 * check, for the rest of the day. Its texts stayed ACCEPTED for over 90
 * seconds in testing, so a check at one minute would learn nothing.
 *
 * Production and testing share one SwiftQom account and its 1,000 requests an
 * hour, which sending uses too, so this asks at most 8 a minute, oldest
 * first, and runs on one server only (`SMS_DELIVERY_SWEEP=off` on the other).
 * Between due checks it sleeps until the next one, so the database is not
 * queried every tick while a Pindo message waits for its hourly check.
 */

export const CHECK_AFTER_MS = 60_000;
export const PINDO_FIRST_CHECK_MS = 10 * 60_000;
export const PINDO_RECHECK_MS = 60 * 60_000;
const TICK_MS = 15_000;
/** Per tick: 2 every 15 seconds is 8 a minute. */
export const CHECKS_PER_TICK = 2;
/** A message not reached within a day is left to the Check button. */
export const LOOK_BACK_MS = 24 * 60 * 60 * 1000;
/** Waiting messages read to find the next due check; beyond this, stay awake. */
const NEXT_CHECK_SCAN = 1_000;

export type CheckOne = (
  schoolId: string,
  smsMessageId: string,
) => Promise<{ ok: true } | { ok: false; error: string }>;

const before = (now: Date, ms: number) => new Date(now.getTime() - ms);

/** Accepted, with an id to ask by, and recent enough to be checked automatically. */
function sentRecentlyWhere(now: Date) {
  return {
    status: SmsStatus.SENT,
    providerMessageId: { not: null },
    sentAt: { gte: before(now, LOOK_BACK_MS) },
  };
}

/**
 * Every message the sweep still owes a check, due now or later: a SwiftQom
 * message never checked, or any Pindo message still SENT.
 */
export function awaitingCheckWhere(now: Date) {
  return {
    ...sentRecentlyWhere(now),
    OR: [
      { provider: SmsProviderKind.SWIFTQOM, statusCheckedAt: null },
      { provider: SmsProviderKind.PINDO },
    ],
  };
}

/** The awaiting messages whose check is due now. Mirrors `nextCheckAt`. */
export function dueForCheckWhere(now: Date) {
  return {
    ...sentRecentlyWhere(now),
    OR: [
      {
        provider: SmsProviderKind.SWIFTQOM,
        statusCheckedAt: null,
        sentAt: { lte: before(now, CHECK_AFTER_MS) },
      },
      {
        provider: SmsProviderKind.PINDO,
        sentAt: { lte: before(now, PINDO_FIRST_CHECK_MS) },
        OR: [{ statusCheckedAt: null }, { statusCheckedAt: { lte: before(now, PINDO_RECHECK_MS) } }],
      },
    ],
  };
}

export type AwaitingRow = {
  provider: SmsProviderKind;
  sentAt: Date | null;
  statusCheckedAt: Date | null;
};

/** Pure: when an awaiting message is next due, by the rules above. */
export function nextCheckAt(row: AwaitingRow): Date | null {
  if (!row.sentAt) return null;

  const sent = row.sentAt.getTime();

  if (row.provider === SmsProviderKind.PINDO) {
    const first = sent + PINDO_FIRST_CHECK_MS;
    const again = row.statusCheckedAt ? row.statusCheckedAt.getTime() + PINDO_RECHECK_MS : first;
    return new Date(Math.max(first, again));
  }

  return row.statusCheckedAt ? null : new Date(sent + CHECK_AFTER_MS);
}

/**
 * One tick: checks the messages that are due, at most `CHECKS_PER_TICK`, oldest
 * first. `nextCheckAt` is when the next one falls due — now, if more are due
 * already — and null when nothing is left waiting, so the timer can stop
 * querying until the next send. `idle` is that null.
 */
export async function sweepDeliveries(
  db: PrismaClient,
  check: CheckOne,
  now = new Date(),
): Promise<{ checked: number; idle: boolean; nextCheckAt: Date | null }> {
  const due = await db.smsMessage.findMany({
    where: dueForCheckWhere(now),
    orderBy: [{ sentAt: "asc" }, { id: "asc" }],
    take: CHECKS_PER_TICK,
    select: { id: true, schoolId: true },
  });

  for (const message of due) {
    try {
      const result = await check(message.schoolId, message.id);

      if (!result.ok) {
        // The check still recorded `statusCheckedAt`, so it is not asked
        // again until its next turn.
        console.warn(`[sms:delivery-sweep] ${message.id}: ${result.error}`);
      }
    } catch (error) {
      // Nothing was recorded; the next tick picks it up again.
      console.error(`[sms:delivery-sweep] ${message.id}`, error);
    }
  }

  const waiting = await db.smsMessage.findMany({
    where: awaitingCheckWhere(now),
    take: NEXT_CHECK_SCAN,
    select: { provider: true, sentAt: true, statusCheckedAt: true },
  });

  if (waiting.length === 0) {
    return { checked: due.length, idle: true, nextCheckAt: null };
  }

  const times = waiting.flatMap((row) => nextCheckAt(row) ?? []);
  const earliest =
    waiting.length >= NEXT_CHECK_SCAN || times.length === 0
      ? now
      : new Date(Math.min(...times.map((time) => time.getTime())));

  return { checked: due.length, idle: false, nextCheckAt: earliest };
}

type SweepState = {
  started: boolean;
  running: boolean;
  awake: boolean;
  nudges: number;
  /** No tick queries before this, unless a send nudges it. */
  sleepUntil: number;
};

/**
 * On `globalThis`, because Next bundles instrumentation and the routes that
 * send apart, and module state is not shared between bundles.
 */
function sweepState(): SweepState {
  const scope = globalThis as { __smsDeliverySweep?: SweepState };

  // Awake at start, for messages sent before a restart.
  scope.__smsDeliverySweep ??= {
    started: false,
    running: false,
    awake: true,
    nudges: 0,
    sleepUntil: 0,
  };

  return scope.__smsDeliverySweep;
}

/**
 * Called after a message is accepted. While nothing waits, the timer does not
 * query, so the database can scale to zero overnight.
 */
export function expectDeliveryCheck() {
  const state = sweepState();

  state.awake = true;
  state.sleepUntil = 0;
  state.nudges += 1;
}

/** Production, a provider configured, and not switched off on this server. */
export function deliverySweepEnabled(env: Record<string, string | undefined>) {
  return (
    env.NODE_ENV === "production" &&
    env.NEXT_PHASE !== "phase-production-build" &&
    Boolean(env.SWIFTQOM_API_KEY || env.PINDO_API_TOKEN) &&
    env.SMS_DELIVERY_SWEEP !== "off"
  );
}

export function startDeliverySweep(db: PrismaClient, check: CheckOne) {
  const state = sweepState();

  if (state.started) return;
  state.started = true;

  const timer = setInterval(async () => {
    if (state.running || !state.awake || Date.now() < state.sleepUntil) return;

    state.running = true;
    const nudges = state.nudges;

    try {
      const { nextCheckAt } = await sweepDeliveries(db, check);

      // A send during this tick may not have been in the query: stay awake.
      if (state.nudges === nudges) {
        if (nextCheckAt === null) state.awake = false;
        else state.sleepUntil = nextCheckAt.getTime();
      }
    } catch (error) {
      console.error("[sms:delivery-sweep] tick failed", error);
    } finally {
      state.running = false;
    }
  }, TICK_MS);

  timer.unref();
  console.info(
    "[sms:delivery-sweep] started: SwiftQom once after a minute; Pindo after ten minutes, then hourly",
  );
}
