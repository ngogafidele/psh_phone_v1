"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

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
import { retryBroadcastAction } from "@/lib/actions/messaging";
import { formatNumber } from "@/lib/format";

/** Confirmed, because every retry is billed again. */
export function RetryFailedButton({
  schoolId,
  broadcastId,
  failed,
  perMessage,
  balance,
}: {
  schoolId: string;
  broadcastId: string;
  failed: number;
  /** SMS one copy of this message costs (`creditsFor`). */
  perMessage: number;
  /** The school's SMS left now (`getWallet`, decision Q4). */
  balance: number;
}) {
  const total = failed * perMessage;
  const short = total > balance;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function onRetry() {
    startTransition(async () => {
      const result = await retryBroadcastAction(schoolId, broadcastId).catch(() => ({
        ok: false as const,
        error: "Nothing was sent again: the connection dropped. Try again.",
      }));

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(
        `Sending again to ${result.retried} ${result.retried === 1 ? "parent" : "parents"}.`,
      );
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (pending ? undefined : setOpen(next))}>
      <DialogTrigger render={<Button variant="outline" />}>
        <RotateCcw />
        Retry {formatNumber(failed)} failed
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Send again to the parents it failed to reach?</DialogTitle>
          <DialogDescription>
            The same message goes again to the {failed}{" "}
            {failed === 1 ? "parent" : "parents"} whose last attempt
            failed. Each one is billed again. Anyone it already reached is not
            texted twice.
          </DialogDescription>
        </DialogHeader>

        <dl className="space-y-1.5 rounded-lg border border-border px-3 py-2 text-sm">
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">
              {formatNumber(failed)} {failed === 1 ? "parent" : "parents"} × {perMessage} SMS
            </dt>
            <dd className="font-medium tabular-nums">{formatNumber(total)} SMS</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">SMS in the wallet now</dt>
            <dd className="tabular-nums">{formatNumber(balance)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Balance after sending</dt>
            <dd className={short ? "font-semibold text-danger-strong" : "font-semibold tabular-nums"}>
              {short ? "Not enough SMS" : `${formatNumber(balance - total)} SMS`}
            </dd>
          </div>
        </dl>

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
            Cancel
          </DialogClose>
          <Button
            type="button"
            onClick={onRetry}
            disabled={short}
            pending={pending}
            pendingLabel="Sending…"
          >
            <RotateCcw />
            Send {formatNumber(total)} SMS
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
