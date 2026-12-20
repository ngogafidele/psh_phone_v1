"use client";

import { LogIn } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { markReturnedAction } from "@/app/schools/[schoolId]/(workspace)/permissions/actions";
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
import { formatKigaliTime } from "@/lib/format";

/**
 * Confirms a student is back at school.
 *
 * Confirmed rather than one-click: it closes the permission for good, under
 * the confirming person's name, and the rows sit in a dense list where the
 * wrong one is easy to hit. The time recorded is the moment of confirming,
 * which the question shows ("…returned at 14:32?", PM-02).
 */
export function MarkReturnedButton({
  schoolId,
  permissionId,
  studentName,
}: {
  schoolId: string;
  permissionId: string;
  studentName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  /** The Kigali time when the question was asked. */
  const [time, setTime] = useState("");

  function onConfirm() {
    const formData = new FormData();
    formData.set("permissionId", permissionId);

    startTransition(async () => {
      // A dropped connection is an error that stays, not the error page (PM-08).
      const result = await markReturnedAction(schoolId, formData).catch(() => ({
        ok: false as const,
        error: `${studentName} was not marked returned: the connection dropped. Try again.`,
      }));

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(`${studentName} marked returned.`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (next) setTime(formatKigaliTime(new Date()));
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" aria-label={`Mark ${studentName} returned`} />
        }
      >
        <LogIn /> Mark returned
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            Mark {studentName} returned{time ? ` at ${time}` : ""}?
          </DialogTitle>
          <DialogDescription>
            This records that they are back at school now, under your name. It
            closes the permission and cannot be undone.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <DialogClose
            render={<Button type="button" variant="outline" disabled={pending} />}
          >
            Cancel
          </DialogClose>
          <Button
            type="button"
            onClick={onConfirm}
            pending={pending}
            pendingLabel="Saving…"
          >
            <LogIn />
            Mark returned
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
