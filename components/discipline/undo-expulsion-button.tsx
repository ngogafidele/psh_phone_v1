"use client";

import { Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { undoExpulsionAction } from "@/app/schools/[schoolId]/(workspace)/discipline/decision-actions";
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
import { toast } from "@/lib/toast";
import type { Wording } from "@/lib/wording";

/**
 * Undo expulsion (2026-11-28), for administrators and System Monitors: on the
 * student's discipline page, their profile and the class's Expelled list.
 * Confirmed first. The toast says what came back, since the class may not
 * (full, or the student already placed elsewhere). The server decides again.
 */
export function UndoExpulsionButton({
  schoolId,
  studentId,
  studentName,
  className,
  size = "sm",
  wording,
}: {
  schoolId: string;
  studentId: string;
  studentName: string;
  /** The class they were expelled from, when the page knows it. */
  className?: string | null;
  size?: "sm" | "default";
  /** The school's words; General Education's "class" when not given. */
  wording?: Wording;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function onConfirm() {
    startTransition(async () => {
      const result = await undoExpulsionAction(schoolId, studentId).catch(() => ({
        ok: false as const,
        error: "the connection dropped. Try again.",
      }));

      if (!result.ok) {
        toast.error(`The expulsion was not undone: ${result.error}`, { duration: 10_000 });
        return;
      }

      toast.success(result.message, { duration: 8_000 });
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (pending ? undefined : setOpen(next))}>
      <DialogTrigger
        render={
          <Button variant="outline" size={size} aria-label={`Undo the expulsion of ${studentName}`} />
        }
      >
        <Undo2 /> Undo expulsion
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Undo the expulsion of {studentName}?</DialogTitle>
          <DialogDescription>
            They get back the status they had before and go back into{" "}
            {className ?? `the ${wording?.class ?? "class"} they were expelled from`}, if it has room. The decision
            that expelled them is deleted, and kept on record as deleted.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
            Keep expelled
          </DialogClose>
          <Button type="button" onClick={onConfirm} pending={pending} pendingLabel="Undoing…">
            <Undo2 /> Undo expulsion
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
