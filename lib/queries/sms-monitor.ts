import "server-only";

import { prisma } from "@/lib/db";
import { SmsCreditRequestStatus, type SmsProviderKind } from "@/lib/generated/prisma/enums";
import { configuredProviders, pickProvider } from "@/lib/messaging";
import { allWalletsBalance, chargedMessages } from "@/lib/messaging/wallet";
import { CREDIT_REQUEST_SELECT } from "@/lib/queries/messaging";

/**
 * SMS reads for the System Monitor's `/system` page. Unlike the rest of
 * `lib/queries/messaging.ts`, these read across every school, so they serve
 * only a caller that has passed `requireSystemMonitor()`; never call them
 * from a school's pages.
 */

/**
 * For the System Monitor: every open request, oldest first so none waits
 * forever, with the school's current balance beside it; and the latest
 * decisions.
 */
export async function listCreditRequestsForMonitor() {
  const [pending, decided] = await Promise.all([
    prisma.smsCreditRequest.findMany({
      where: { status: SmsCreditRequestStatus.PENDING },
      orderBy: { createdAt: "asc" },
      select: { ...CREDIT_REQUEST_SELECT, school: { select: { id: true, name: true } } },
    }),
    prisma.smsCreditRequest.findMany({
      where: { status: { not: SmsCreditRequestStatus.PENDING } },
      orderBy: { decidedAt: "desc" },
      take: 20,
      select: { ...CREDIT_REQUEST_SELECT, school: { select: { id: true, name: true } } },
    }),
  ]);

  const balance = await balancesBySchool([
    ...new Set(pending.map((request) => request.school.id)),
  ]);

  return {
    pending: pending.map((request) => ({
      ...request,
      schoolBalance: balance.get(request.school.id) ?? 0,
    })),
    decided,
  };
}

export type MonitorCreditRequests = Awaited<ReturnType<typeof listCreditRequestsForMonitor>>;

/**
 * Wallet balances keyed by school, the same derivation as `walletBalance`:
 * two grouped queries in all rather than two per school. Every school when
 * `schoolIds` is omitted; a school with no history is absent, meaning 0.
 */
async function balancesBySchool(schoolIds?: string[]) {
  const balance = new Map<string, number>();

  if (schoolIds?.length === 0) {
    return balance;
  }

  const scope = schoolIds ? { schoolId: { in: schoolIds } } : {};

  const [grants, charges] = await Promise.all([
    prisma.smsCreditRequest.groupBy({
      by: ["schoolId"],
      where: { ...scope, status: SmsCreditRequestStatus.APPROVED },
      _sum: { approvedQuantity: true },
    }),
    prisma.smsMessage.groupBy({
      by: ["schoolId"],
      where: { ...scope, ...chargedMessages },
      _sum: { creditsCharged: true },
    }),
  ]);

  for (const row of grants) balance.set(row.schoolId, row._sum.approvedQuantity ?? 0);
  for (const row of charges) {
    balance.set(row.schoolId, (balance.get(row.schoolId) ?? 0) - (row._sum.creditsCharged ?? 0));
  }

  return balance;
}

/** For the System Monitor's allocate dialog: every school's balance. */
export async function getSchoolBalances(): Promise<Record<string, number>> {
  return Object.fromEntries(await balancesBySchool());
}

/** For the System Monitor: SMS granted to schools and not yet spent, all schools together. */
export function getUnusedGrantedSms() {
  return allWalletsBalance(prisma);
}

export type SmsProviderSummary = {
  /** What new messages go through now: the choice, or the fallback. */
  active: SmsProviderKind;
  /** The real providers with credentials on this server. */
  configured: SmsProviderKind[];
  /** The last switch, if anyone has switched. */
  lastSwitch: { provider: SmsProviderKind; by: string; at: Date } | null;
};

/** For the System Monitor: which SMS provider sends, and who chose it. */
export async function getSmsProviderSummary(): Promise<SmsProviderSummary> {
  const setting = await prisma.smsProviderSetting.findUnique({
    where: { id: 1 },
    select: { provider: true, updatedAt: true, changedBy: { select: { name: true } } },
  });
  const configured = configuredProviders();

  return {
    active: pickProvider(setting?.provider ?? null, configured),
    configured,
    lastSwitch: setting
      ? { provider: setting.provider, by: setting.changedBy.name, at: setting.updatedAt }
      : null,
  };
}
