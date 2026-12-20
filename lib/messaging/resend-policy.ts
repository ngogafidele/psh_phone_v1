import { prisma } from "@/lib/db";
import { SmsProviderKind } from "@/lib/generated/prisma/enums";
import { getActiveSmsProviderKind } from "@/lib/messaging";

/**
 * Sending a failed text again is paused while Pindo is the active provider
 * (2026-11-03, decided with the user): Pindo charges for every text it
 * accepts, delivered or not, so resends cost the company. System Monitors may
 * still resend, as they keep every capability.
 *
 * Covers broadcast Retry, discipline Text again and Send all again, and a
 * permission's Text again after a failure — not the first text about a
 * permission sent later, which is not a resend.
 *
 * Pages pass whether they show the monitor's view (`access.role`), so a
 * monitor viewing as an administrator sees what an administrator sees;
 * actions pass `access.isMonitor`, so the monitor keeps the ability.
 */
export async function canResendSms(asMonitor: boolean): Promise<boolean> {
  if (asMonitor) return true;

  return (await getActiveSmsProviderKind(prisma)) !== SmsProviderKind.PINDO;
}

export const RESEND_PAUSED =
  "Sending failed texts again is paused for now. Ask your System Monitor if one must go again.";
