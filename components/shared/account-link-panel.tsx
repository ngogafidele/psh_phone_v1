"use client";

import { Check, Copy, Info, MailCheck, MailWarning } from "lucide-react";
import { useState } from "react";
import { toast } from "@/lib/toast";

import { Button } from "@/components/ui/button";
import type { LinkDelivery } from "@/lib/account-link-delivery";
import { formatDateTime } from "@/lib/format";

/**
 * A just-issued account link, with Copy and how long it lasts.
 *
 * Shared by every dialog that issues one — creating a school, adding a monitor
 * or staff, resetting a password — so the wording is the same everywhere. A
 * System Monitor can view an unused link again from System links on /system;
 * a school administrator sees it only here (a decision, 2026-10-20).
 */
export function AccountLinkPanel({
  link,
  holder,
  viewer,
  delivery,
}: {
  link: { url: string; expiresAt: Date };
  /** How the link went out (email or SMS); absent where nothing was attempted. */
  delivery?: LinkDelivery | null;
  /** Who it is passed to, e.g. "the administrator" or "them". */
  holder: string;
  viewer: "monitor" | "school";
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy — select the link and copy it manually.");
    }
  }

  return (
    <div className="space-y-2">
      {delivery?.via !== "none" && delivery?.status === "sent" ? (
        <p className="flex items-start gap-2 rounded-lg border border-success/25 bg-success-soft px-3 py-2 text-sm text-success-strong">
          <MailCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {delivery.via === "email" ? "Emailed" : "Texted"} to{" "}
            <span className="font-medium">{delivery.to}</span>. You can also pass the link on
            yourself.
          </span>
        </p>
      ) : delivery?.via !== "none" && delivery?.status === "failed" ? (
        <p className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning-soft px-3 py-2 text-sm text-warning-strong">
          <MailWarning className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Not {delivery.via === "email" ? "emailed" : "texted"}
            {delivery.to ? ` to ${delivery.to}` : ""}: {delivery.reason} Copy the link below and pass
            it on yourself.
          </span>
        </p>
      ) : delivery?.via === "none" ? (
        <p className="text-sm text-muted-foreground">
          {delivery.reason} Copy the link below and pass it on yourself.
        </p>
      ) : null}

      <p className="text-sm font-medium">Account link</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg bg-secondary px-3 py-2 font-mono text-sm select-all">
          {link.url}
        </code>
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="flex items-start gap-2 rounded-lg border border-info/25 bg-info-soft px-3 py-2 text-sm text-info-strong">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          Pass it to {holder}. It lets them choose their password, works once,
          and expires on {formatDateTime(link.expiresAt)}.{" "}
          {viewer === "monitor"
            ? "Until it is used, it stays under System links on this page."
            : "If it is lost, a System Monitor can show it again or issue a new one."}
        </span>
      </p>
    </div>
  );
}
