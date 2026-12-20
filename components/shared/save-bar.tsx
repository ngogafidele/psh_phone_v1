"use client";

import { CircleAlert, CircleCheck, Dot, Save, Undo2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatKigaliTime, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

export type SaveState = "idle" | "saving" | "saved" | "failed";

/**
 * The bar under a grid of entries (marks, remarks) that always says where
 * things stand (MASTER §8): "12 unsaved changes" → "Saving…" → "Saved 14:32"
 * (Kigali time) or "Not saved". It stays on screen, stuck to the bottom, so
 * the answer to "did it save?" never needs a scroll or a toast.
 *
 * Discard asks first: it throws away typed work that cannot be got back.
 */
export function SaveBar({
  state,
  failureMessage,
  savedAt,
  changeCount,
  invalidCount,
  noun,
  saveLabel,
  saveButtonId,
  onSave,
  onDiscard,
}: {
  state: SaveState;
  /** Why the last save failed, when it did; a dropped connection by default. */
  failureMessage?: string;
  /** When the last save succeeded, for "Saved 14:32". */
  savedAt: Date | null;
  changeCount: number;
  invalidCount: number;
  /** What a change is, singular and plural: ["mark", "marks"]. */
  noun: [string, string];
  saveLabel: string;
  /** So the last cell's Enter can move here. */
  saveButtonId?: string;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const saving = state === "saving";
  const dirty = changeCount > 0;
  const word = (count: number) => (count === 1 ? noun[0] : noun[1]);

  let status;
  if (saving) {
    status = <span className="text-muted-foreground">Saving…</span>;
  } else if (state === "failed" && dirty) {
    status = (
      <span className="flex items-start gap-1.5 text-danger-strong">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        {failureMessage ??
          "Not saved. Your changes are still on screen. Check your connection and try again."}
      </span>
    );
  } else if (dirty) {
    status = (
      <span className="flex items-center gap-1 text-warning-strong">
        <Dot className="-ml-1.5 size-6 shrink-0" aria-hidden />
        <span>
          <span className="font-semibold tabular-nums">{formatNumber(changeCount)}</span> unsaved{" "}
          {changeCount === 1 ? "change" : "changes"}
          {invalidCount > 0 ? (
            <span className="text-danger-strong">
              {" "}
              · {formatNumber(invalidCount)} {invalidCount === 1 ? "needs" : "need"} correcting
            </span>
          ) : null}
        </span>
      </span>
    );
  } else if (savedAt) {
    status = (
      <span className="flex items-center gap-1.5 text-success-strong">
        <CircleCheck className="size-4 shrink-0" aria-hidden />
        Saved {formatKigaliTime(savedAt)}
      </span>
    );
  } else {
    status = <span className="text-muted-foreground">No unsaved changes</span>;
  }

  return (
    <div
      data-print="hide"
      className={cn(
        "sticky bottom-0 z-20 -mx-4 border-t border-border bg-card px-4 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:bottom-4 sm:mx-0 sm:rounded-xl sm:border sm:shadow-lg",
        dirty && "sm:ring-1 sm:ring-warning/40",
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Only the words are announced, not the buttons, on every change. */}
        <p role="status" className="text-sm">
          {status}
        </p>
        <div className="flex gap-2 max-sm:[&>*]:grow">
          {dirty ? (
            <Button type="button" variant="outline" disabled={saving} onClick={() => setConfirming(true)}>
              <Undo2 /> Discard
            </Button>
          ) : null}
          <Button
            id={saveButtonId}
            type="button"
            className="min-w-36"
            onClick={onSave}
            disabled={!dirty || invalidCount > 0}
            pending={saving}
            pendingLabel="Saving…"
          >
            <Save /> {saveLabel}
          </Button>
        </div>
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Discard {formatNumber(changeCount)} unsaved {word(changeCount)}?
            </DialogTitle>
            <DialogDescription>
              What you typed since the last save is cleared. The saved {noun[1]} stay as they are.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Keep editing</DialogClose>
            <Button
              variant="destructive-solid"
              onClick={() => {
                setConfirming(false);
                onDiscard();
              }}
            >
              <Undo2 /> Discard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
