"use client";

import { History, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";

import { invoiceHistoryAction } from "@/app/system/invoice-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { formatFrancs } from "@/lib/finance";
import { formatDateTime } from "@/lib/format";
import type { InvoiceChangeRow } from "@/lib/queries/invoices";

const ACTION_LABELS: Record<InvoiceChangeRow["action"], string> = {
  CREATED: "Made",
  UPDATED: "Changed",
  PAID: "Marked paid",
  UNPAID: "Marked unpaid",
  REMOVED: "Removed",
};

/**
 * Every change to one invoice, newest first: who, when, and what it altered.
 * Read when the dialog opens rather than with the page, as a list of
 * invoices would otherwise carry every history with it.
 */
export function InvoiceHistoryDialog({ invoiceId, number }: { invoiceId: string; number: string }) {
  const [history, setHistory] = useState<InvoiceChangeRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onOpenChange(open: boolean) {
    if (!open) return;
    setError(null);
    startTransition(async () => {
      const result = await invoiceHistoryAction(invoiceId);
      if (result.ok) setHistory(result.history);
      else setError(result.error);
    });
  }

  return (
    <Dialog onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`History of ${number}`} />}>
        <History />
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>History of {number}</DialogTitle>
          <DialogDescription>Every change, who made it and when, newest first.</DialogDescription>
        </DialogHeader>

        {error ? (
          <p className="py-4 text-sm text-danger-strong">{error}</p>
        ) : pending || !history ? (
          <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Loading…
          </p>
        ) : (
          <ol className="divide-y divide-border">
            {history.map((change) => (
              <li key={change.id} className="space-y-1 py-3">
                <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span className={change.action === "REMOVED" ? "font-medium text-danger-strong" : "font-medium"}>
                    {ACTION_LABELS[change.action]}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(new Date(change.changedAt))} · {change.changedBy}
                  </span>
                </p>
                {change.action === "CREATED" ? (
                  <p className="text-sm text-muted-foreground">
                    {change.lineCount} {change.lineCount === 1 ? "line" : "lines"}, total{" "}
                    <span className="tabular-nums">{formatFrancs(change.total)}</span>
                  </p>
                ) : change.changes.length > 0 ? (
                  <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
                    {change.changes.map((text) => (
                      <li key={text} className="break-words">
                        {text}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
