// Relative imports, and the client passed in, so `prisma/verify-wallet.mts`
// runs this exact code against the real database.
import { Prisma, type PrismaClient } from "../generated/prisma/client.ts";
import { SmsCreditRequestStatus, SmsStatus } from "../generated/prisma/enums.ts";

/**
 * A school's SMS wallet.
 *
 * There is no balance column. The wallet is
 *
 *   every approved request's `approvedQuantity`
 *   less every message's `creditsCharged`, except messages that failed
 *
 * so it is always exactly what was granted less what was used. The exception
 * is the refund: a failed message is never paid for, and nothing has to
 * remember to put credit back. That includes one the provider accepted and
 * later reported undelivered (decided 2026-10-27, after SwiftQom's gateway
 * failed a morning of ETAG's notices): the parent never got it, and sending it
 * again is charged afresh. FAILED is final — a delivery check never moves it —
 * so a refund is never taken back.
 *
 * Spending is serialised per school: `reserveCredits` locks the school's row
 * before reading the balance, inside the caller's transaction, so two sends
 * at once cannot both spend the last SMS. Approving only adds, so it needs no
 * lock. A System Monitor's reduction takes away, so it takes the same lock
 * (`reduceCredits`).
 */

type Db = PrismaClient | Prisma.TransactionClient;

/** Messages that count against the wallet: all but the failed ones. */
export const chargedMessages = {
  status: { not: SmsStatus.FAILED },
} satisfies Prisma.SmsMessageWhereInput;

export type WalletSummary = { granted: number; used: number; balance: number };

export function walletBalance(db: Db, schoolId: string): Promise<WalletSummary> {
  return sumWallets(db, { schoolId });
}

/**
 * Every school's wallet added together: SMS the System Monitor has granted
 * that no school has spent yet. Equal to the sum of each school's balance,
 * because `reserveCredits` never lets one go below zero.
 */
export function allWalletsBalance(db: Db): Promise<WalletSummary> {
  return sumWallets(db, {});
}

async function sumWallets(db: Db, scope: { schoolId?: string }): Promise<WalletSummary> {
  const [granted, used] = await Promise.all([
    db.smsCreditRequest.aggregate({
      where: { ...scope, status: SmsCreditRequestStatus.APPROVED },
      _sum: { approvedQuantity: true },
    }),
    db.smsMessage.aggregate({
      where: { ...scope, ...chargedMessages },
      _sum: { creditsCharged: true },
    }),
  ]);

  const grantedTotal = granted._sum.approvedQuantity ?? 0;
  const usedTotal = used._sum.creditsCharged ?? 0;

  return { granted: grantedTotal, used: usedTotal, balance: grantedTotal - usedTotal };
}

export type Reservation =
  | { ok: true; balanceAfter: number }
  | { ok: false; error: string; balance: number };

export function insufficientMessage(needed: number, balance: number) {
  return balance <= 0
    ? `The school's SMS wallet is empty — this needs ${needed} SMS. A school administrator can ask for more on the Messaging page.`
    : `Not enough SMS in the wallet: this needs ${needed}, and ${balance} ${balance === 1 ? "is" : "are"} left. Send to fewer parents, shorten the message, or ask for more on the Messaging page.`;
}

/**
 * Checks the school can pay for `needed` SMS, holding a lock on the school
 * until the caller's transaction ends. Call it inside the transaction that
 * writes the messages, before writing them — the lock is what makes "check,
 * then spend" safe.
 */
export async function reserveCredits(
  tx: Prisma.TransactionClient,
  schoolId: string,
  needed: number,
): Promise<Reservation> {
  // Row lock rather than an advisory lock: it is released with the
  // transaction, and nothing else in the app writes School rows at send time.
  await tx.$executeRaw`SELECT 1 FROM "School" WHERE "id" = ${schoolId} FOR UPDATE`;

  const { balance } = await walletBalance(tx, schoolId);

  if (needed > balance) {
    return { ok: false, error: insufficientMessage(needed, balance), balance };
  }

  return { ok: true, balanceAfter: balance - needed };
}

/**
 * A System Monitor takes `quantity` unused SMS back out of a school's wallet.
 *
 * Written as an allocation with a negative quantity, so the derived balance
 * counts it with no special case. Only what is unused can be taken: messages
 * still sending are already charged, so the balance read under the lock is
 * exactly what is free. Call inside a transaction.
 */
export async function reduceCredits(
  tx: Prisma.TransactionClient,
  input: { schoolId: string; quantity: number; monitorId: string; note: string },
): Promise<Reservation> {
  // The same lock as sending: a send and a reduction cannot both take the
  // last SMS, and the wallet never goes below zero.
  const check = await reserveCredits(tx, input.schoolId, input.quantity);

  if (!check.ok) {
    const { balance } = check;
    return {
      ok: false,
      balance,
      error:
        balance <= 0
          ? "This school's wallet is already empty; there is nothing to take back."
          : `Only ${balance} unused SMS ${balance === 1 ? "is" : "are"} in this school's wallet, so at most ${balance} can be taken back.`,
    };
  }

  await tx.smsCreditRequest.create({
    data: {
      schoolId: input.schoolId,
      isAllocation: true,
      status: SmsCreditRequestStatus.APPROVED,
      requestedQuantity: input.quantity,
      approvedQuantity: -input.quantity,
      requestedById: input.monitorId,
      decidedById: input.monitorId,
      decidedAt: new Date(),
      decisionNote: input.note,
    },
  });

  return check;
}
