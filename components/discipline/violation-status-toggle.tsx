"use client";

import { Ban, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { toggleViolationAction } from "@/app/schools/[schoolId]/(workspace)/discipline/actions";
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
 * Retires or restores a violation. There is no delete: records reference it,
 * and the foreign key is RESTRICT so history cannot be orphaned.
 *
 * A labelled button, not a bare icon (DI-18). Retiring asks first, as
 * switching off a subject does; restoring is one tap, since it takes nothing
 * away.
 */
export function ViolationStatusToggle({
  schoolId,
  violationId,
  violationName,
  isActive,
}: {
  schoolId: string;
  violationId: string;
  violationName: string;
  isActive: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function onToggle() {
    const formData = new FormData();
    formData.set("violationId", violationId);

    startTransition(async () => {
      const result = await toggleViolationAction(schoolId, formData);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(isActive ? `${violationName} retired.` : `${violationName} restored.`);
      setOpen(false);
      router.refresh();
    });
  }

  if (!isActive) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={onToggle}
        pending={pending}
        pendingLabel="Restoring…"
        aria-label={`Restore ${violationName}`}
      >
        <RotateCcw /> Restore
      </Button>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (pending ? undefined : setOpen(next))}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" aria-label={`Retire ${violationName}`} />
        }
      >
        <Ban /> Retire
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Retire {violationName}?</DialogTitle>
          <DialogDescription>
            It is no longer offered when recording a violation. Records already
            made keep it, with their points, and you can restore it at any time.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose
            render={<Button type="button" variant="outline" disabled={pending} />}
          >
            Keep it
          </DialogClose>
          <Button
            type="button"
            variant="destructive-solid"
            onClick={onToggle}
            pending={pending}
            pendingLabel="Retiring…"
          >
            <Ban /> Retire violation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
