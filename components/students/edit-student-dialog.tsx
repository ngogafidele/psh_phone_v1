"use client";

import { Pencil, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  updateStudentAction,
  type ActionResult,
} from "@/app/schools/[schoolId]/(workspace)/students/actions";
import {
  focusFirstProblem,
  StudentFormFields,
  type StudentFormValues,
} from "@/components/students/student-form-fields";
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
import { updateStudentSchema } from "@/lib/schemas/students";
import type { Wording } from "@/lib/wording";

/**
 * Corrects a registered student's details. Rendered only for administrators;
 * `updateStudentAction` refuses anyone else regardless.
 *
 * `trigger="icon"` is the compact per-row control on the roster; `"button"`
 * is the labelled one in the profile header; `"phone"` is "Edit phone" on the
 * profile's Parent 1 card when the number is unusable.
 */
const DISCARD_MESSAGE = "Close without saving? Your changes will be lost.";

export function EditStudentDialog({
  schoolId,
  studentId,
  studentNumber,
  studentName,
  values,
  trigger = "button",
  wording,
}: {
  schoolId: string;
  studentId: string;
  studentNumber: string;
  studentName: string;
  values: StudentFormValues;
  trigger?: "button" | "icon" | "phone";
  wording: Wording;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  function reset() {
    setErrors({});
    setFormError(null);
  }

  function handle(result: ActionResult) {
    if (!result.ok) {
      setFormError(result.error);
      setErrors(result.fieldErrors ?? {});
      focusFirstProblem(formRef.current);
      return;
    }

    toast.success("Student details saved.");
    setOpen(false);
    setDirty(false);
    reset();
    router.refresh();
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    reset();

    const formData = new FormData(event.currentTarget);
    formData.set("studentId", studentId);

    const parsed = updateStudentSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      focusFirstProblem(formRef.current);
      return;
    }

    startTransition(async () => {
      handle(await updateStudentAction(schoolId, formData));
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          // Never mid-save, and not over unsaved edits without asking (SA-06).
          if (pending) return;
          if (dirty && !window.confirm(DISCARD_MESSAGE)) return;
          reset();
          setDirty(false);
        }
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={
          trigger === "icon" ? (
            <Button variant="ghost" size="icon-sm" aria-label={`Edit ${studentName}`} />
          ) : trigger === "phone" ? (
            <Button variant="outline" size="sm" />
          ) : (
            <Button variant="outline" />
          )
        }
      >
        <Pencil />
        {trigger === "icon" ? null : trigger === "phone" ? "Edit phone" : "Edit details"}
      </DialogTrigger>

      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit {studentName}</DialogTitle>
          <DialogDescription>
            The student ID stays as issued. {wording.Class} placement is changed from the
            {wording.class} pages, where the history of the move is kept.
          </DialogDescription>
        </DialogHeader>

        <form ref={formRef} onSubmit={onSubmit} onInput={() => setDirty(true)} noValidate>
          <StudentFormFields
            idPrefix={`edit-${studentId}`}
            errors={errors}
            defaults={values}
            allContacts
            studentNumber={{ value: studentNumber, note: "cannot be changed" }}
          />

          {formError ? (
            // Beside the Save button and focused, so it is seen (SA-01).
            <div data-form-error tabIndex={-1} className="mt-6 rounded-lg outline-none">
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            </div>
          ) : null}

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
              Cancel
            </DialogClose>
            <Button type="submit" pending={pending} pendingLabel="Saving…">
              <Save />
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
