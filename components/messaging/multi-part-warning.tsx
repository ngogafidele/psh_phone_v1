"use client";

import { TriangleAlert } from "lucide-react";

import { formatNumber } from "@/lib/format";
import {
  BROADCAST_MAX_SEGMENTS,
  SMS_MAX_LENGTH,
  SMS_PART_LENGTH,
} from "@/lib/messaging/templates";

/**
 * Past 160 characters each parent's copy is sent, and billed, as several SMS
 * (asked for 2026-10-30): said plainly, with what it costs the wallet, under
 * the message and again before sending. Past the limit the count line's own
 * error takes over.
 */
export function MultiPartWarning({
  segments,
  units,
  recipients,
  billed,
  hasContactLine,
}: {
  segments: number;
  units: number;
  recipients: number;
  billed: number;
  hasContactLine: boolean;
}) {
  if (segments < 2 || segments > BROADCAST_MAX_SEGMENTS) return null;

  const counted = hasContactLine ? " characters, the number line included," : " characters";
  const shorten =
    segments === 2
      ? `Keep it to ${SMS_MAX_LENGTH}${counted} to use 1.`
      : `Keep it to ${2 * SMS_PART_LENGTH}${counted} to use 2, or ${SMS_MAX_LENGTH} to use 1.`;

  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning-soft px-3 py-2 text-sm text-warning-strong"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>
        <span className="font-semibold">This message will use {segments} SMS per parent.</span>{" "}
        It is longer than {SMS_MAX_LENGTH} characters ({formatNumber(units)}), so each
        parent&apos;s copy is sent and billed as {segments} SMS
        {recipients > 0
          ? `: ${formatNumber(billed)} SMS from the wallet for ${formatNumber(recipients)} ${recipients === 1 ? "parent" : "parents"}.`
          : "."}{" "}
        {shorten}
      </p>
    </div>
  );
}
