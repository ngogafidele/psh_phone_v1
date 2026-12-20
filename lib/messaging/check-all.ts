// Relative imports, and the database client and the check passed in:
// `prisma/verify-check-all.mts` runs this against the real database with the
// provider's answer stubbed.
import type { PrismaClient } from "../generated/prisma/client.ts";
import { SmsStatus } from "../generated/prisma/enums.ts";

/**
 * Check all (2026-10-30, asked for by the user): from Messaging, ask the
 * provider about every message of one school still SENT — checked before or
 * not, of every kind — oldest first, at most `CHECK_ALL_LIMIT` a press. Each
 * goes through `checkSmsDelivery` (passed in), as the Check button does.
 *
 * It runs after the response (`after()`), four at a time. Progress is kept in
 * this process's memory, not the database: a restart loses only the progress
 * line, and each check stands on its own. One run per school at a time.
 *
 * Callers resolve school access first and pass the school the server returned.
 */

/** A press asks at most this many of the account's 1,000 requests an hour. */
export const CHECK_ALL_LIMIT = 100;
const CONCURRENCY = 4;

export type CheckAllRun = {
  total: number;
  done: number;
  delivered: number;
  failed: number;
  startedAt: Date;
  finishedAt: Date | null;
};

function stillSentWhere(schoolId: string) {
  return { schoolId, status: SmsStatus.SENT, providerMessageId: { not: null } };
}

/** What Check all would ask about: accepted, with an id to ask by. */
export function countStillSent(db: PrismaClient, schoolId: string) {
  return db.smsMessage.count({ where: stillSentWhere(schoolId) });
}

/** On `globalThis`: the action and the page are bundled apart. */
function runs(): Map<string, CheckAllRun> {
  const scope = globalThis as { __smsCheckAllRuns?: Map<string, CheckAllRun> };

  scope.__smsCheckAllRuns ??= new Map();

  return scope.__smsCheckAllRuns;
}

/** The school's run in progress, or its last one since the server started. */
export function getCheckAllRun(schoolId: string): CheckAllRun | null {
  return runs().get(schoolId) ?? null;
}

export async function startCheckAll(
  db: PrismaClient,
  schoolId: string,
): Promise<
  | { ok: true; ids: string[]; remaining: number }
  | { ok: false; error: string }
> {
  const previous = runs().get(schoolId);

  if (previous && !previous.finishedAt) {
    return { ok: false, error: "A check of every message is already running." };
  }

  // Claimed before the first await, so a second press finds it running.
  const run: CheckAllRun = {
    total: 0,
    done: 0,
    delivered: 0,
    failed: 0,
    startedAt: new Date(),
    finishedAt: null,
  };
  runs().set(schoolId, run);

  try {
    const [messages, stillSent] = await Promise.all([
      db.smsMessage.findMany({
        where: stillSentWhere(schoolId),
        orderBy: [{ sentAt: "asc" }, { id: "asc" }],
        take: CHECK_ALL_LIMIT,
        select: { id: true },
      }),
      countStillSent(db, schoolId),
    ]);

    if (messages.length === 0) {
      restore(schoolId, run, previous);
      return { ok: false, error: "No message is waiting for a delivery answer." };
    }

    run.total = messages.length;

    return { ok: true, ids: messages.map((message) => message.id), remaining: stillSent - messages.length };
  } catch (error) {
    restore(schoolId, run, previous);
    throw error;
  }
}

function restore(schoolId: string, run: CheckAllRun, previous: CheckAllRun | undefined) {
  if (runs().get(schoolId) !== run) return;

  if (previous) runs().set(schoolId, previous);
  else runs().delete(schoolId);
}

/** Never throws: it runs after the response, where nobody would hear it. */
/** What `checkSmsDelivery` answers, as much as this needs. */
export type CheckForAll = (
  schoolId: string,
  smsMessageId: string,
) => Promise<{ ok: true; status: SmsStatus } | { ok: false; error: string }>;

export async function runCheckAll(check: CheckForAll, schoolId: string, ids: string[]) {
  const run = runs().get(schoolId);

  if (!run || run.finishedAt) return;

  try {
    for (let start = 0; start < ids.length; start += CONCURRENCY) {
      await Promise.all(
        ids.slice(start, start + CONCURRENCY).map(async (id) => {
          try {
            const outcome = await check(schoolId, id);

            if (outcome.ok && outcome.status === SmsStatus.DELIVERED) run.delivered += 1;
            if (outcome.ok && outcome.status === SmsStatus.FAILED) run.failed += 1;
          } catch (error) {
            console.error(`[sms:check-all] ${id}`, error);
          } finally {
            run.done += 1;
          }
        }),
      );
    }
  } finally {
    run.finishedAt = new Date();
  }
}
