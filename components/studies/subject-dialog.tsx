"use client";

import { Loader2, Plus, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  createSubjectAction,
  updateSubjectAction,
  type ActionResult,
} from "@/app/schools/[schoolId]/(workspace)/studies/actions";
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
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { subjectSchema } from "@/lib/schemas/studies";

export type SubjectDialogExisting = {
  id: string;
  name: string;
  code: string | null;
  maxMarks: number;
  /** Periods a week it should have here (Timetable); null for no target. */
  periodsPerWeek: number | null;
  /** Its teacher on this level in the current academic year. */
  teacher: { id: string; name: string } | null;
};

/** A staff member who can be chosen as the teacher. */
export type SubjectTeacherOption = { id: string; name: string; position: string };

/**
 * Adds a subject to one level, or edits an existing one: a name, an optional
 * code, its maximum marks per term, and an optional teacher for the whole
 * level this academic year. The
 * level is the page's; the server checks the school offers it, and an edit
 * never moves a subject to another level.
 */
export function SubjectDialog({
  schoolId,
  level,
  existing,
  teachers,
  yearName,
  trigger,
}: {
  schoolId: string;
  level: string;
  existing?: SubjectDialogExisting;
  /** Teaching staff still in post, by name. */
  teachers: SubjectTeacherOption[];
  /** The current academic year; null when the school has none yet. */
  yearName: string | null;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const editing = Boolean(existing);
  const prefix = existing ? `subject-${existing.id}` : "subject-new";
  // A current teacher who has since left teaching is still offered, so saving
  // a new name does not take them off.
  const current = existing?.teacher ?? null;
  const formerTeacher =
    current && !teachers.some((teacher) => teacher.id === current.id) ? current : null;

  function onOpenChange(next: boolean) {
    if (next) {
      setErrors({});
      setFormError(null);
    }
    setOpen(next);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    const parsed = subjectSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      let result: ActionResult;

      if (existing) {
        formData.set("subjectId", existing.id);
        result = await updateSubjectAction(schoolId, formData);
      } else {
        result = await createSubjectAction(schoolId, level, formData);
      }

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(editing ? "Subject updated." : `Subject added to ${level}.`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={trigger as React.ReactElement} />

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${existing!.name}` : `Add a subject to ${level}`}</DialogTitle>
          <DialogDescription>
            {editing
              ? `A subject of ${level}. Its name, code, maximum marks, periods a week and teacher can be changed.`
              : `It is taught in ${level} only. A subject in another level is added there.`}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <Field data-invalid={Boolean(errors.name)}>
                <FieldLabel htmlFor={`${prefix}-name`}>Subject</FieldLabel>
                <Input
                  id={`${prefix}-name`}
                  name="name"
                  defaultValue={existing?.name}
                  placeholder="Mathematics"
                  aria-invalid={Boolean(errors.name)}
                  autoFocus
                />
                <FieldError errors={errors.name?.map((message) => ({ message }))} />
              </Field>

              <Field data-invalid={Boolean(errors.code)}>
                <FieldLabel htmlFor={`${prefix}-code`}>
                  Code <span className="text-muted-foreground">(optional)</span>
                </FieldLabel>
                <Input
                  id={`${prefix}-code`}
                  name="code"
                  defaultValue={existing?.code ?? ""}
                  placeholder="MATH"
                  className="uppercase"
                  aria-invalid={Boolean(errors.code)}
                />
                <FieldError errors={errors.code?.map((message) => ({ message }))} />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={Boolean(errors.maxMarks)}>
              <FieldLabel htmlFor={`${prefix}-maxMarks`}>Max total marks</FieldLabel>
              <Input
                id={`${prefix}-maxMarks`}
                name="maxMarks"
                inputMode="numeric"
                defaultValue={existing?.maxMarks ?? ""}
                placeholder="100"
                className="w-32 tabular-nums"
                aria-invalid={Boolean(errors.maxMarks)}
              />
              <FieldDescription>
                What the subject is out of in one term, CAT and exam together. Its weight on the report card.
              </FieldDescription>
              <FieldError errors={errors.maxMarks?.map((message) => ({ message }))} />
            </Field>

            <Field data-invalid={Boolean(errors.periodsPerWeek)}>
              <FieldLabel htmlFor={`${prefix}-periodsPerWeek`}>
                Periods a week <span className="text-muted-foreground">(optional)</span>
              </FieldLabel>
              <Input
                id={`${prefix}-periodsPerWeek`}
                name="periodsPerWeek"
                inputMode="numeric"
                defaultValue={existing?.periodsPerWeek ?? ""}
                placeholder="6"
                className="w-32 tabular-nums"
                aria-invalid={Boolean(errors.periodsPerWeek)}
              />
              <FieldDescription>For the Timetable, which counts the periods placed against it.</FieldDescription>
              <FieldError errors={errors.periodsPerWeek?.map((message) => ({ message }))} />
            </Field>
            </div>

            {yearName ? (
              <Field data-invalid={Boolean(errors.teacherId)}>
                <FieldLabel htmlFor={`${prefix}-teacher`}>
                  Teacher <span className="text-muted-foreground">(optional)</span>
                </FieldLabel>
                <NativeSelect
                  id={`${prefix}-teacher`}
                  name="teacherId"
                  defaultValue={current?.id ?? ""}
                  aria-invalid={Boolean(errors.teacherId)}
                >
                  <option value="">No teacher yet</option>
                  {formerTeacher ? (
                    <option value={formerTeacher.id}>
                      {formerTeacher.name} (no longer teaching)
                    </option>
                  ) : null}
                  {teachers.map((teacher) => (
                    <option key={teacher.id} value={teacher.id}>
                      {teacher.name} · {teacher.position}
                    </option>
                  ))}
                </NativeSelect>
                <FieldDescription>
                  {teachers.length === 0 && !formerTeacher
                    ? "No teaching staff yet. Add them under Staff, then choose one here."
                    : `Teaches it to all of ${level} in ${yearName}.`}
                </FieldDescription>
                <FieldError errors={errors.teacherId?.map((message) => ({ message }))} />
              </Field>
            ) : (
              <FieldDescription>
                A teacher can be chosen once the school has an academic year.
              </FieldDescription>
            )}
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : editing ? <Save /> : <Plus />}
              {editing ? "Save changes" : "Add subject"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
