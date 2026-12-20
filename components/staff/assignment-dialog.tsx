"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  createAssignmentAction,
  type ActionResult,
} from "@/app/schools/[schoolId]/(workspace)/staff/actions";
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
import { NativeSelect } from "@/components/ui/native-select";
import { staffAssignmentRoleLabel } from "@/lib/format";
import { StaffAssignmentRole } from "@/lib/generated/prisma/enums";
import { createAssignmentSchema } from "@/lib/schemas/staff";
import type { Wording } from "@/lib/wording";

export type ClassOption = {
  id: string;
  name: string;
  level: string;
  trade?: { name: string } | null;
};
/** Sorted into the school's level order by the caller. */
export type SubjectOption = {
  id: string;
  name: string;
  code: string | null;
  level: string;
  /** A TVET module's trade; none when shared by the level's trades. */
  trade?: { name: string } | null;
};

/** Subjects under their level (and trade, at TVET), keeping the order given. */
function byLevel(subjects: SubjectOption[]) {
  const groups = new Map<string, SubjectOption[]>();
  for (const subject of subjects) {
    const label = subject.trade ? `${subject.level} · ${subject.trade.name}` : subject.level;
    groups.set(label, [...(groups.get(label) ?? []), subject]);
  }
  return [...groups.entries()];
}

export function AssignmentDialog({
  schoolId,
  staffMemberId,
  staffName,
  classes,
  subjects,
  wording: w,
}: {
  schoolId: string;
  staffMemberId: string;
  staffName: string;
  classes: ClassOption[];
  subjects: SubjectOption[];
  wording: Wording;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [role, setRole] = useState<StaffAssignmentRole>(
    StaffAssignmentRole.SUBJECT_TEACHER,
  );

  // A class-teacher post covers the whole class, so the subject is not offered.
  const subjectApplies = role !== StaffAssignmentRole.CLASS_TEACHER;

  function reset() {
    setErrors({});
    setFormError(null);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    reset();

    const formData = new FormData(event.currentTarget);
    formData.set("staffMemberId", staffMemberId);

    if (!subjectApplies) {
      formData.set("subjectId", "");
    }

    const parsed = createAssignmentSchema.safeParse(
      Object.fromEntries(formData),
    );

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      const result: ActionResult = await createAssignmentAction(
        schoolId,
        formData,
      );

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success("Assignment added.");
      setOpen(false);
      reset();
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger
        render={
          <Button size="sm" variant="outline">
            <Plus /> Assign
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Assign {staffName}</DialogTitle>
          <DialogDescription>
            Add {w.aClass} or {w.subject} post for the current academic year.
          </DialogDescription>
        </DialogHeader>

        {classes.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            This school has no {w.classes} in the current academic year yet.
          </p>
        ) : (
          <form onSubmit={onSubmit} noValidate>
            <FieldGroup>
              {formError ? (
                <Callout tone="danger" role="alert">
                  {formError}
                </Callout>
              ) : null}

              <Field data-invalid={Boolean(errors.role)}>
                <FieldLabel htmlFor="role">Role</FieldLabel>
                <NativeSelect
                  id="role"
                  name="role"
                  value={role}
                  onChange={(event) =>
                    setRole(event.target.value as StaffAssignmentRole)
                  }
                  aria-invalid={Boolean(errors.role)}
                >
                  {Object.values(StaffAssignmentRole).map((value) => (
                    <option key={value} value={value}>
                      {staffAssignmentRoleLabel(value, w)}
                    </option>
                  ))}
                </NativeSelect>
                <FieldError
                  errors={errors.role?.map((message) => ({ message }))}
                />
              </Field>

              <Field data-invalid={Boolean(errors.classId)}>
                <FieldLabel htmlFor="classId">{w.Class}</FieldLabel>
                <NativeSelect
                  id="classId"
                  name="classId"
                  defaultValue=""
                  aria-invalid={Boolean(errors.classId)}
                >
                  <option value="" disabled>
                    Choose {w.aClass}
                  </option>
                  {classes.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name} · {option.level}
                      {option.trade ? ` · ${option.trade.name}` : ""}
                    </option>
                  ))}
                </NativeSelect>
                <FieldError
                  errors={errors.classId?.map((message) => ({ message }))}
                />
              </Field>

              {subjectApplies ? (
                <Field data-invalid={Boolean(errors.subjectId)}>
                  <FieldLabel htmlFor="subjectId">
                    {w.Subject}
                    {role === StaffAssignmentRole.ASSISTANT ? (
                      <span className="text-muted-foreground"> (optional)</span>
                    ) : null}
                  </FieldLabel>
                  <NativeSelect
                    id="subjectId"
                    name="subjectId"
                    defaultValue=""
                    aria-invalid={Boolean(errors.subjectId)}
                  >
                    <option value="">
                      {role === StaffAssignmentRole.ASSISTANT
                        ? `No specific ${w.subject}`
                        : `Choose ${w.aSubject}`}
                    </option>
                    {/* Each level has its own subjects, so two may share a name. */}
                    {byLevel(subjects).map(([level, options]) => (
                      <optgroup key={level} label={level}>
                        {options.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.name}
                            {option.code ? ` (${option.code})` : ""}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </NativeSelect>
                  <FieldError
                    errors={errors.subjectId?.map((message) => ({ message }))}
                  />
                </Field>
              ) : (
                <FieldDescription>
                  A {w.classTeacher} post covers the whole {w.class}, so no {w.subject} is
                  recorded. Only one person can hold it per {w.class} per year.
                </FieldDescription>
              )}
            </FieldGroup>

            <DialogFooter className="mt-6">
              <DialogClose render={<Button type="button" variant="outline" />}>
                Cancel
              </DialogClose>
              <Button type="submit" disabled={pending}>
                {pending ? <Loader2 className="animate-spin" /> : <Plus />}
                Add assignment
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
