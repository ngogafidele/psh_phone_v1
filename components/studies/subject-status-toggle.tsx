"use client";

import { Ban, Loader2, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { toggleSubjectAction } from "@/app/schools/[schoolId]/(workspace)/studies/actions";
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
 * Switches a subject off (confirmed) or back on (one click). There is no
 * delete: teaching posts refer to subjects.
 */
export function SubjectStatusToggle({
  schoolId,
  subjectId,
  subjectName,
  isActive,
  activeAssignments,
}: {
  schoolId: string;
  subjectId: string;
  subjectName: string;
  isActive: boolean;
  activeAssignments: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function setActive(active: boolean) {
    const formData = new FormData();
    formData.set("subjectId", subjectId);
    formData.set("active", String(active));

    startTransition(async () => {
      const result = await toggleSubjectAction(schoolId, formData);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(active ? `${subjectName} is offered again.` : `${subjectName} switched off.`);
      setOpen(false);
      router.refresh();
    });
  }

  if (!isActive) {
    return (
      <Button
        variant="outline"
        size="sm"
        pending={pending}
        pendingLabel="Offering…"
        onClick={() => setActive(true)}
        aria-label={`Offer ${subjectName} again`}
      >
        <RotateCcw /> Offer again
      </Button>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="destructive" size="sm" aria-label={`Switch off ${subjectName}`}>
            <Ban /> Switch off
          </Button>
        }
      />

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Switch off {subjectName}?</DialogTitle>
          <DialogDescription>
            It will no longer be offered for new teaching posts. It is kept,
            and you can switch it back on at any time.
            {activeAssignments > 0
              ? ` ${activeAssignments} current ${activeAssignments === 1 ? "post stays" : "posts stay"} as they are.`
              : ""}
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>
            Cancel
          </DialogClose>
          <Button
            type="button"
            variant="destructive"
            onClick={() => setActive(false)}
            disabled={pending}
          >
            {pending ? <Loader2 className="animate-spin" /> : <Ban />}
            Switch off
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
