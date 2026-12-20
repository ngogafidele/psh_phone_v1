"use client";

import { UserMinus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { dropStudentAction } from "@/app/schools/[schoolId]/(workspace)/students/actions";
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
import type { Wording } from "@/lib/wording";

/**
 * Removes one student from this class.
 *
 * Confirmed rather than one-click: it changes a roster other people are
 * working from, and the row it acts on sits in a dense table where the wrong
 * one is easy to hit.
 *
 * The wording says what actually happens — the student stays registered, the
 * enrolment ends — because "remove" next to a person's name reads like
 * deletion, and this is not that.
 */
export function DropStudentButton({
  schoolId,
  classId,
  className,
  studentId,
  studentName,
  wording,
}: {
  schoolId: string;
  classId: string;
  className: string;
  studentId: string;
  studentName: string;
  wording: Wording;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function onConfirm() {
    const formData = new FormData();
    formData.set("studentId", studentId);

    startTransition(async () => {
      const result = await dropStudentAction(schoolId, classId, formData);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(`${studentName} removed from ${className}.`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Remove ${studentName} from ${className}`}
            title={`Remove from ${className}`}
            className="text-danger-strong hover:bg-danger-soft hover:text-danger-strong"
          >
            <UserMinus />
          </Button>
        }
      />

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Remove {studentName} from {className}?</DialogTitle>
          <DialogDescription>
            They stay registered at this school and keep their student ID, and
            their discipline history is untouched. The enrolment is ended rather
            than deleted, so this {wording.class} stays part of their record — they will
            show as “Not enrolled” until placed in another {wording.class}.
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
            variant="destructive-solid"
            onClick={onConfirm}
            pending={pending}
            pendingLabel="Removing…"
          >
            <UserMinus />
            Remove from {wording.class}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
