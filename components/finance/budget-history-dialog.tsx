"use client";

import { History } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { categoryLabel, formatFrancs } from "@/lib/finance";
import { formatDateTime } from "@/lib/format";
import type { BudgetChangeRow } from "@/lib/queries/finance";

const ACTION_LABELS = { CREATED: "Added", UPDATED: "Changed", REMOVED: "Removed" } as const;

/**
 * Every change to a period's budget lines, newest first: what each line was
 * set to, by whom and when. Budgets stay editable after their period ends, so
 * this is how a later change is seen.
 */
export function BudgetHistoryDialog({ periodLabel, history }: { periodLabel: string; history: BudgetChangeRow[] }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>
        <History /> History
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Budget history, {periodLabel}</DialogTitle>
          <DialogDescription>Every line added, changed or removed, as it stood after the change.</DialogDescription>
        </DialogHeader>

        {history.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">Nothing has been budgeted for this period yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Change</TableHead>
                <TableHead>Line</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.map((change) => (
                <TableRow key={change.id}>
                  <TableCell className="text-sm whitespace-nowrap">
                    <span className="block">{formatDateTime(change.changedAt)}</span>
                    <span className="block text-xs text-muted-foreground">{change.changedBy}</span>
                  </TableCell>
                  <TableCell className={change.action === "REMOVED" ? "text-danger-strong" : undefined}>
                    {ACTION_LABELS[change.action]}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <span className="block">
                      {change.kind === "COST" ? "Cost" : "Revenue"} · {categoryLabel(change.category)}
                    </span>
                    {change.description || change.school ? (
                      <span className="block text-xs text-muted-foreground">
                        {[change.description, change.school].filter(Boolean).join(" · ")}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatFrancs(change.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DialogContent>
    </Dialog>
  );
}
