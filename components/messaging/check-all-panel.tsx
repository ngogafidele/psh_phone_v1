"use client";

import { Loader2, RefreshCw, SearchCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "@/lib/toast";

import { AutoRefresh } from "@/components/messaging/auto-refresh";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { checkAllSentAction } from "@/lib/actions/messaging";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { CheckAllRun } from "@/lib/messaging/check-all";

/**
 * Check all, on Messaging: every message still Accepted is asked about at
 * once, up to `limit` a press. The check runs after the response, so the page
 * refreshes itself until it is done.
 */
export function CheckAllPanel({
  schoolId,
  stillSent,
  limit,
  run,
}: {
  schoolId: string;
  stillSent: number;
  limit: number;
  run: CheckAllRun | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const running = run !== null && run.finishedAt === null;

  function onCheckAll() {
    startTransition(async () => {
      const result = await checkAllSentAction(schoolId);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.info(
        `Checking ${formatNumber(result.checking)} ${result.checking === 1 ? "message" : "messages"}.${
          result.remaining > 0
            ? ` ${formatNumber(result.remaining)} more wait for another press.`
            : ""
        }`,
      );
      router.refresh();
    });
  }

  const unanswered = run ? run.done - run.delivered - run.failed : 0;

  return (
    <Card className="gap-3 px-5">
      <AutoRefresh active={running} intervalMs={3000} />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info-strong">
            <SearchCheck className="size-5" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-medium">Delivery check</p>
            <p className="text-sm text-muted-foreground">
              {running
                ? `Checking ${formatNumber(run.done)} of ${formatNumber(run.total)} messages…`
                : stillSent === 0
                  ? "Every message has a delivery answer."
                  : `${formatNumber(stillSent)} ${stillSent === 1 ? "message is" : "messages are"} accepted but not yet confirmed. Each is checked once automatically, a minute after sending.`}
            </p>
          </div>
        </div>

        {!running && stillSent > 0 ? (
          <Button type="button" variant="outline" onClick={onCheckAll} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Check all ({formatNumber(Math.min(stillSent, limit))})
          </Button>
        ) : null}
      </div>

      {run && run.finishedAt ? (
        <p className="border-t border-border pt-3 text-xs text-muted-foreground">
          Last check of all, {formatDateTime(run.finishedAt)}: {formatNumber(run.done)} checked —{" "}
          {formatNumber(run.delivered)} delivered, {formatNumber(run.failed)} failed,{" "}
          {formatNumber(unanswered)} with no answer yet.
        </p>
      ) : null}
    </Card>
  );
}
