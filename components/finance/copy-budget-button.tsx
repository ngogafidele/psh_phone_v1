"use client";

import { Copy, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { copyBudgetAction } from "@/app/system/budget-actions";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/shared/callout";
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
import { formatFrancs } from "@/lib/finance";
import type { BudgetCopySource } from "@/lib/queries/finance";

/**
 * Starts an empty budget from the nearest earlier one, confirmed with what
 * it brings. The server checks again that the budget is still empty and the
 * source is still the one shown.
 */
export function CopyBudgetButton({
  period,
  periodLabel,
  source,
}: {
  /** The empty budget's slug. */
  period: string;
  periodLabel: string;
  source: BudgetCopySource;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onOpenChange(next: boolean) {
    if (next) setError(null);
    setOpen(next);
  }

  function confirm() {
    setError(null);
    const formData = new FormData();
    formData.set("period", period);
    formData.set("source", source.slug);
    formData.set("lines", String(source.lines));

    startTransition(async () => {
      const result = await copyBudgetAction(formData);
      if (!result.ok) {
        setError(result.error);
        router.refresh();
        return;
      }
      toast.success(`Copied ${source.lines} ${source.lines === 1 ? "line" : "lines"} from ${source.label}.`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="outline" />}>
        <Copy /> Copy from {source.label}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Copy the {source.label} budget?</DialogTitle>
          <DialogDescription>
            Its {source.lines} {source.lines === 1 ? "line" : "lines"} become the {periodLabel} budget:{" "}
            {formatFrancs(source.cost)} of costs and {formatFrancs(source.revenue)} of revenue. You can change or remove
            any line afterwards; {source.label} stays as it is.
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <Callout tone="danger" role="alert">
            {error}
          </Callout>
        ) : null}
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <Button type="button" onClick={confirm} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Copy />}
            Copy {source.lines} {source.lines === 1 ? "line" : "lines"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
