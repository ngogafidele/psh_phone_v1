"use client";

import { Ban, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { toggleDecisionTypeAction } from "@/app/schools/[schoolId]/(workspace)/discipline/decision-actions";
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

/**
 * Retires or restores one of the school's decisions (2026-11-28), as
 * violations are: no delete, since decisions taken hold it. Retiring asks
 * first; restoring is one tap.
 */
export function DecisionTypeStatusToggle({
  schoolId,
  decisionTypeId,
  name,
  isActive,
}: {
  schoolId: string;
  decisionTypeId: string;
  name: string;
  isActive: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function onToggle() {
    const formData = new FormData();
    formData.set("decisionTypeId", decisionTypeId);
    // The state wanted, not a flip, so a double press cannot undo itself.
    formData.set("isActive", String(!isActive));

    startTransition(async () => {
      const result = await toggleDecisionTypeAction(schoolId, formData);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(isActive ? `${name} retired.` : `${name} restored.`);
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
        aria-label={`Restore ${name}`}
      >
        <RotateCcw /> Restore
      </Button>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (pending ? undefined : setOpen(next))}>
      <DialogTrigger
        render={<Button variant="outline" size="sm" aria-label={`Retire ${name}`} />}
      >
        <Ban /> Retire
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Retire {name}?</DialogTitle>
          <DialogDescription>
            It is no longer offered when taking a decision. Decisions already taken
            keep it, and you can restore it at any time.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
            Keep it
          </DialogClose>
          <Button
            type="button"
            variant="destructive-solid"
            onClick={onToggle}
            pending={pending}
            pendingLabel="Retiring…"
          >
            <Ban /> Retire decision
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
