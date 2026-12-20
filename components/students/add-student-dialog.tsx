"use client";

import { UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  createStudentAction,
  type ActionResult,
} from "@/app/schools/[schoolId]/(workspace)/students/actions";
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
import {
  focusFirstProblem,
  StudentFormFields,
} from "@/components/students/student-form-fields";
import { StudentStatus } from "@/lib/generated/prisma/enums";
import { createStudentSchema } from "@/lib/schemas/students";
import type { Wording } from "@/lib/wording";

/**
 * Registers a student: their record and their student number, no class.
 *
 * Enrolment is a separate step on the class pages, so this form deliberately
 * asks for no class at all. The student appears on the roster immediately,
 * marked "Not enrolled" until someone places them — which is the honest state
 * for a child who has been admitted but not yet timetabled.
 */
const DISCARD_MESSAGE = "Close without adding this student? What you typed will be lost.";

export function AddStudentDialog({
  schoolId,
  nextStudentNumber,
  wording,
}: {
  schoolId: string;
  /**
   * The ID this student will most likely get. Shown rather than typed, and
   * described as the next one rather than promised: the server assigns the
   * real number at save time, and another registration in between moves it on.
   */
  nextStudentNumber: string;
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

    toast.success("Student registered.");
    setOpen(false);
    setDirty(false);
    reset();
    router.refresh();
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    reset();

    const formData = new FormData(event.currentTarget);
    const parsed = createStudentSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      focusFirstProblem(formRef.current);
      return;
    }

    startTransition(async () => {
      handle(await createStudentAction(schoolId, formData));
    });
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          // Never mid-save, and not over typed input without asking (SA-06).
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
          <Button>
            <UserPlus /> Add student
          </Button>
        }
      />

      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add a student</DialogTitle>
          <DialogDescription>
            The student ID is assigned automatically. Placing them in {wording.aClass} is
            done from the {wording.class} itself.
          </DialogDescription>
        </DialogHeader>

        <form ref={formRef} onSubmit={onSubmit} onInput={() => setDirty(true)} noValidate>
          <StudentFormFields
            idPrefix="add-student"
            errors={errors}
            studentNumber={{ value: nextStudentNumber, note: "assigned automatically" }}
            defaults={{
              name: "",
              gender: "",
              dateOfBirth: "",
              admissionDate: today,
              status: StudentStatus.ACTIVE,
              phone: null,
              email: null,
              parent1Name: null,
              parent1Phone: null,
              parent2Name: null,
              parent2Phone: null,
              district: null,
              sector: null,
              cell: null,
              village: null,
            }}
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
              <UserPlus />
              Add student
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
