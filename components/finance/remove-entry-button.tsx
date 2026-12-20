"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { removeBudgetLineAction } from "@/app/system/budget-actions";
import { removeCostAction, removeRevenueAction } from "@/app/system/finance-actions";
import { removeInvoiceAction } from "@/app/system/invoice-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/**
 * Removes a cost, a payment, a budget line or an invoice, confirmed. The entry is kept
 * in the database (removed softly, with who removed it) but leaves every
 * figure.
 */

const REMOVE = {
  cost: { action: removeCostAction, done: "Cost removed.", effect: "It leaves every period and year total." },
  revenue: { action: removeRevenueAction, done: "Payment removed.", effect: "It leaves every period and year total." },
  budgetLine: {
    action: removeBudgetLineAction,
    done: "Budget line removed.",
    effect: "It leaves this period's budget; the budget's history keeps it.",
  },
  invoice: {
    action: removeInvoiceAction,
    done: "Invoice removed.",
    effect: "It leaves the list of invoices and their totals, and its number is not used again.",
  },
} as const;
export function RemoveEntryButton({
  kind,
  id,
  label,
}: {
  kind: keyof typeof REMOVE;
  id: string;
  /** What it is called in the dialog, e.g. "Hosting". */
  label: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      const result = await REMOVE[kind].action(id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(REMOVE[kind].done);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={`Remove ${label}`} className="text-muted-foreground hover:text-danger-strong" />}
      >
        <Trash2 />
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Remove {label}?</DialogTitle>
          <DialogDescription>
            {REMOVE[kind].effect} The record is kept, with who removed it and when.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Keep it</DialogClose>
          <Button type="button" variant="destructive" onClick={confirm} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
            Remove
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
