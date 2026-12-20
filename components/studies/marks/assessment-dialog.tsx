"use client";

import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  createAssessmentAction,
  deleteAssessmentAction,
  updateAssessmentAction,
  type ActionResult,
} from "@/app/schools/[schoolId]/(workspace)/studies/classes/actions";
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatNumber } from "@/lib/format";
import type { AssessmentKindName } from "@/lib/marks";
import type { Wording } from "@/lib/wording";

type Target = { classId: string; subjectId: string; termId: string };

type Existing = { id: string; title: string; maxScore: number; markCount: number };

/** Each kind's words: "a CAT", "Add the exam", "Add formative" (TVET, 2026-12-09). */
const KIND_TEXT: Record<
  AssessmentKindName,
  { what: string; title: string; button: string; added: string; placeholder: string }
> = {
  CAT: { what: "a CAT", title: "Add a CAT", button: "Add CAT", added: "CAT added.", placeholder: "20" },
  EXAM: { what: "the exam", title: "Add the exam", button: "Add exam", added: "Exam added.", placeholder: "100" },
  FORMATIVE: {
    what: "a formative assessment",
    title: "Add a formative assessment",
    button: "Add formative assessment",
    added: "Formative assessment added.",
    placeholder: "20",
  },
  INTEGRATED: {
    what: "an integrated assessment",
    title: "Add an integrated assessment",
    button: "Add integrated assessment",
    added: "Integrated assessment added.",
    placeholder: "50",
  },
  COMPREHENSIVE: {
    what: "a comprehensive assessment",
    title: "Add a comprehensive assessment",
    button: "Add comprehensive assessment",
    added: "Comprehensive assessment added.",
    placeholder: "100",
  },
};

/** What the dialog says a new test's marks are scaled to. */
function scaledTo(kind: AssessmentKindName, subject: string) {
  if (kind === "CAT") return `the ${subject}'s CAT share`;
  if (kind === "EXAM") return `the ${subject}'s exam share`;
  return `the ${subject}'s weight, with the other ${KIND_TEXT[kind].what.split(" ")[1]} assessments`;
}

/**
 * Adds a CAT or the exam to a subject's sheet for the term, or edits one: its
 * name and what it is out of. Editing also offers Delete, confirmed in the
 * same dialog and saying how many marks go with the test.
 */
export function AssessmentDialog({
  schoolId,
  kind,
  target,
  existing,
  defaultTitle,
  trigger,
  wording,
}: {
  schoolId: string;
  kind: AssessmentKindName;
  /** The class, subject and term a new test is for. */
  target?: Target;
  existing?: Existing;
  /** What a blank name becomes, e.g. "CAT 3". */
  defaultTitle?: string;
  trigger: React.ReactNode;
  /** The school's words; only adding a test shows them, so editing may leave it out. */
  wording?: Wording;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const editing = Boolean(existing);
  const prefix = existing ? `test-${existing.id}` : `test-new-${kind}`;
  const text = KIND_TEXT[kind];

  function onOpenChange(next: boolean) {
    if (next) {
      setErrors({});
      setFormError(null);
      setConfirmingDelete(false);
    }
    setOpen(next);
  }

  function finish(result: ActionResult, success: string) {
    if (!result.ok) {
      setFormError(result.error);
      setErrors(result.fieldErrors ?? {});
      return;
    }

    toast.success(success);
    setOpen(false);
    router.refresh();
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      if (existing) {
        formData.set("assessmentId", existing.id);
        finish(await updateAssessmentAction(schoolId, formData), "Test updated.");
      } else if (target) {
        formData.set("classId", target.classId);
        formData.set("subjectId", target.subjectId);
        formData.set("termId", target.termId);
        formData.set("kind", kind);
        finish(await createAssessmentAction(schoolId, formData), text.added);
      }
    });
  }

  function onDelete() {
    if (!existing) return;

    const formData = new FormData();
    formData.set("assessmentId", existing.id);

    startTransition(async () => {
      finish(await deleteAssessmentAction(schoolId, formData), `${existing.title} deleted.`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={trigger as React.ReactElement} />

      <DialogContent className="sm:max-w-sm">
        {confirmingDelete && existing ? (
          <>
            <DialogHeader>
              <DialogTitle>Delete {existing.title}?</DialogTitle>
              <DialogDescription>
                {existing.markCount === 0
                  ? "No marks have been entered on it yet."
                  : `Its ${formatNumber(existing.markCount)} ${existing.markCount === 1 ? "mark is" : "marks are"} deleted with it, and the results are worked out again without it.`}{" "}
                This cannot be undone.
              </DialogDescription>
            </DialogHeader>
            {formError ? (
              <p role="alert" className="text-sm text-danger-strong">
                {formError}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setConfirmingDelete(false)}>
                Keep it
              </Button>
              <Button type="button" variant="destructive" onClick={onDelete} disabled={pending}>
                {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
                Delete test
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{editing ? `Edit ${existing!.title}` : text.title}</DialogTitle>
              <DialogDescription>
                {editing
                  ? "Its name, and what it is out of."
                  : `Give ${text.what} any maximum; marks are scaled to ${scaledTo(kind, wording?.subject ?? "subject")}.`}
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={onSubmit} noValidate>
              <FieldGroup>
                {formError ? (
                  <Callout tone="danger" role="alert">
                    {formError}
                  </Callout>
                ) : null}

                <Field data-invalid={Boolean(errors.title)}>
                  <FieldLabel htmlFor={`${prefix}-title`}>
                    Name {editing ? null : <span className="text-muted-foreground">(optional)</span>}
                  </FieldLabel>
                  <Input
                    id={`${prefix}-title`}
                    name="title"
                    defaultValue={existing?.title ?? ""}
                    placeholder={defaultTitle}
                    aria-invalid={Boolean(errors.title)}
                  />
                  {editing ? null : <FieldDescription>Left blank, it is called {defaultTitle}.</FieldDescription>}
                  <FieldError errors={errors.title?.map((message) => ({ message }))} />
                </Field>

                <Field data-invalid={Boolean(errors.maxScore)}>
                  <FieldLabel htmlFor={`${prefix}-max`}>Out of</FieldLabel>
                  <Input
                    id={`${prefix}-max`}
                    name="maxScore"
                    inputMode="numeric"
                    defaultValue={existing?.maxScore ?? ""}
                    placeholder={text.placeholder}
                    className="w-28 tabular-nums"
                    aria-invalid={Boolean(errors.maxScore)}
                    autoFocus
                  />
                  <FieldError errors={errors.maxScore?.map((message) => ({ message }))} />
                </Field>
              </FieldGroup>

              <DialogFooter className="mt-6 sm:justify-between">
                {editing ? (
                  <Button type="button" variant="ghost" className="text-danger-strong" onClick={() => setConfirmingDelete(true)}>
                    <Trash2 /> Delete
                  </Button>
                ) : (
                  <span />
                )}
                <div className="flex gap-2">
                  <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
                  <Button type="submit" disabled={pending}>
                    {pending ? <Loader2 className="animate-spin" /> : editing ? <Save /> : <Plus />}
                    {editing ? "Save" : text.button}
                  </Button>
                </div>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
