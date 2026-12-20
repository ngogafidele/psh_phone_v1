// Relative imports, and the database client and provider passed in rather
// than imported: `prisma/verify-broadcast.mts` runs this exact code, raw SQL
// included, against the real database with a stubbed provider.
import { TRANSACTION_OPTIONS } from "../constants.ts";
import { Prisma, type PrismaClient } from "../generated/prisma/client.ts";
import { SmsStatus, type SmsProviderKind } from "../generated/prisma/enums.ts";
import { expectDeliveryCheck } from "./delivery-sweep.ts";
import { withAccountHint, type SmsProvider, type SmsResult } from "./provider.ts";
import { smsSegments } from "./templates.ts";
import { reserveCredits } from "./wallet.ts";

/**
 * Sending one message to many guardians.
 *
 * The same outbox rule as `send.ts` — write the intent, attempt, reconcile —
 * done in bulk, because the per-message version costs three database round
 * trips a guardian and this database's round trips are measured in seconds.
 *
 *   1. `createBroadcast` checks the school's wallet can pay for every copy,
 *      then writes the broadcast and every guardian's row as PENDING, in one
 *      transaction, before anything is sent. The rows are the charge.
 *   2. `deliverMessages` sends them a few at a time and writes the outcomes
 *      back in batches. It runs after the response (`after()`), so the person
 *      who pressed Send watches progress on the broadcast page instead of a
 *      spinner.
 *
 * If the process dies midway, the rows not reached stay PENDING and the page
 * says it is not known whether they went out — the same honesty the single
 * send has. They are never re-sent automatically: resending a message that did
 * leave would text a parent twice.
 *
 * Callers resolve school access first and pass the school the server returned.
 */

/** Requests in flight at once. SwiftQom takes one number per request. */
const CONCURRENCY = 4;

/** Outcomes written per UPDATE — also how often the progress on screen moves. */
const WRITE_EVERY = 20;

export type OutgoingMessage = { id: string; toPhone: string; body: string };

export type BroadcastDraft = {
  schoolId: string;
  body: string;
  requestedById: string;
  recipients: { studentId: string; to: string }[];
  /** The active provider, recorded on every copy; `deliverMessages` must use it. */
  provider: SmsProviderKind;
};

export type CreateBroadcastResult =
  | { ok: true; broadcastId: string; messages: OutgoingMessage[]; charged: number }
  | { ok: false; error: string };

/** What one copy of a body costs the wallet: its SMS parts. */
export function creditsFor(body: string) {
  return Math.max(1, smsSegments(body) ?? 1);
}

export async function createBroadcast(
  db: PrismaClient,
  draft: BroadcastDraft,
): Promise<CreateBroadcastResult> {
  const perCopy = creditsFor(draft.body);
  const charged = perCopy * draft.recipients.length;

  return db.$transaction(async (tx): Promise<CreateBroadcastResult> => {
    // Before anything is written, and under the school's lock until commit.
    const wallet = await reserveCredits(tx, draft.schoolId, charged);

    if (!wallet.ok) {
      return { ok: false, error: wallet.error };
    }

    const broadcast = await tx.smsBroadcast.create({
      data: {
        schoolId: draft.schoolId,
        body: draft.body,
        requestedById: draft.requestedById,
      },
      select: { id: true },
    });

    const messages = await tx.smsMessage.createManyAndReturn({
      data: draft.recipients.map((recipient) => ({
        schoolId: draft.schoolId,
        studentId: recipient.studentId,
        // The student relation's own copy of the school; a CHECK pins it.
        studentSchoolId: draft.schoolId,
        broadcastId: broadcast.id,
        // The relation's own copy of the school; a CHECK pins it to schoolId.
        broadcastSchoolId: draft.schoolId,
        toPhone: recipient.to,
        body: draft.body,
        creditsCharged: perCopy,
        provider: draft.provider,
        requestedById: draft.requestedById,
        attempts: 1,
      })),
      select: { id: true, toPhone: true, body: true },
    });

    return { ok: true, broadcastId: broadcast.id, messages, charged };
  }, TRANSACTION_OPTIONS);
}

/**
 * New rows for every guardian whose latest attempt in this broadcast failed.
 * A retry is a second row, as with the single send: "we tried twice" stays on
 * the record. It is charged again — the failed attempt was refunded by
 * failing — so the wallet is checked again too.
 *
 * Each retry is recorded under the failed attempt's sender, the broadcast's
 * author, not whoever pressed Retry (2026-11-03, decided with the user): it is
 * the same message, and its words already end with their number.
 */
export async function createRetries(
  db: PrismaClient,
  schoolId: string,
  broadcastId: string,
  /** The provider active now, which may not be the one the first attempt used. */
  provider: SmsProviderKind,
): Promise<
  | { ok: true; messages: OutgoingMessage[] }
  | { ok: false; error: string }
> {
  const attempts = await db.smsMessage.findMany({
    where: { schoolId, broadcastId },
    orderBy: { createdAt: "asc" },
    select: { studentId: true, toPhone: true, body: true, status: true, requestedById: true },
  });

  if (attempts.some((attempt) => attempt.status === SmsStatus.PENDING)) {
    return {
      ok: false,
      error:
        "Some messages in this broadcast are still being sent, or never finished. Wait for it to finish before retrying.",
    };
  }

  // Ascending, so the last write per number is its latest attempt.
  const latest = new Map<string, (typeof attempts)[number]>();
  for (const attempt of attempts) latest.set(attempt.toPhone, attempt);

  const failed = [...latest.values()].filter(
    (attempt) => attempt.status === SmsStatus.FAILED,
  );

  if (failed.length === 0) {
    return { ok: false, error: "No parent in this broadcast is waiting on a retry." };
  }

  const charged = failed.reduce((sum, attempt) => sum + creditsFor(attempt.body), 0);

  return db.$transaction(async (tx) => {
    const wallet = await reserveCredits(tx, schoolId, charged);

    if (!wallet.ok) {
      return { ok: false as const, error: wallet.error };
    }

    const messages = await tx.smsMessage.createManyAndReturn({
      data: failed.map((attempt) => ({
        schoolId,
        studentId: attempt.studentId,
        studentSchoolId: attempt.studentId ? schoolId : null,
        broadcastId,
        broadcastSchoolId: schoolId,
        toPhone: attempt.toPhone,
        body: attempt.body,
        creditsCharged: creditsFor(attempt.body),
        provider,
        requestedById: attempt.requestedById,
        attempts: 1,
      })),
      select: { id: true, toPhone: true, body: true },
    });

    return { ok: true as const, messages };
  }, TRANSACTION_OPTIONS);
}

type Settled = { id: string; result: SmsResult };

async function withRetry<T>(work: () => Promise<T>, tries = 3): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_000 * attempt));
    }
  }
}

/**
 * One UPDATE for a batch of outcomes, each row with its own values — Prisma
 * has no bulk update that takes a value per row, and a statement per guardian
 * is what this is avoiding. Only PENDING rows move, so an outcome can never
 * overwrite something already decided.
 */
async function writeOutcomes(db: PrismaClient, batch: Settled[]) {
  const now = new Date().toISOString();

  const rows = batch.map(({ id, result }) =>
    result.ok
      ? Prisma.sql`(${id}, 'SENT', ${now}, ${result.providerMessageId}, ${result.providerStatus}, NULL)`
      : Prisma.sql`(${id}, 'FAILED', NULL, NULL, NULL, ${result.error})`,
  );

  await withRetry(
    () => db.$executeRaw`
      UPDATE "SmsMessage" AS m SET
        "status" = v.status::"SmsStatus",
        "sentAt" = v.sent_at::timestamp(3),
        "providerMessageId" = v.provider_message_id,
        "providerStatus" = v.provider_status,
        "failureReason" = v.failure_reason,
        "updatedAt" = ${now}::timestamp(3)
      FROM (VALUES ${Prisma.join(rows)})
        AS v(id, status, sent_at, provider_message_id, provider_status, failure_reason)
      WHERE m.id = v.id AND m.status = 'PENDING'
    `,
  );

  if (batch.some(({ result }) => result.ok)) expectDeliveryCheck();
}

/**
 * Sends each message and records how it went. Never throws: this runs after
 * the response, where an exception has nobody to reach.
 */
export async function deliverMessages(
  db: PrismaClient,
  provider: SmsProvider,
  messages: OutgoingMessage[],
): Promise<void> {
  const buffer: Settled[] = [];
  const writes: Promise<void>[] = [];
  let next = 0;
  /** Set once the provider refuses the account itself. */
  let halted: string | null = null;

  const flush = () => {
    if (buffer.length === 0) return;

    writes.push(
      writeOutcomes(db, buffer.splice(0)).catch((error) => {
        // Those rows stay PENDING, which the page reports as unknown.
        console.error("[sms:broadcast] could not record outcomes", error);
      }),
    );
  };

  async function worker() {
    while (!halted && next < messages.length) {
      const message = messages[next++]!;
      const result = await provider.send({ to: message.toPhone, body: message.body });

      if (!result.ok && result.stopsBatch) {
        halted ??= withAccountHint(result.error);
      }

      buffer.push({
        id: message.id,
        result: !result.ok && result.stopsBatch ? { ...result, error: withAccountHint(result.error) } : result,
      });

      if (buffer.length >= WRITE_EVERY) flush();
    }
  }

  try {
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    flush();

    if (halted) {
      // Not attempted: failed with the account's reason, so a retry can pick
      // them up once the account is sorted out.
      const unsent = messages.slice(next).map((message) => message.id);

      if (unsent.length > 0) {
        writes.push(
          withRetry(() =>
            db.smsMessage.updateMany({
              where: { id: { in: unsent }, status: SmsStatus.PENDING },
              data: { status: SmsStatus.FAILED, failureReason: `Not sent: ${halted}` },
            }),
          ).then(
            () => undefined,
            (error) => console.error("[sms:broadcast] could not mark unsent", error),
          ),
        );
      }
    }

    await Promise.all(writes);
  } catch (error) {
    console.error("[sms:broadcast] delivery stopped", error);
  }
}
