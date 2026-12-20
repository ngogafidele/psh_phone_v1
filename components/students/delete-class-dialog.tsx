"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import {
  deleteClassAction,
  type DeleteClassResult,
} from "@/app/schools/[schoolId]/(workspace)/students/actions";
import { Callout } from "@/components/shared/callout";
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
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { ClassDeleteImpact } from "@/lib/class-delete";
import { formatNumber } from "@/lib/format";
import { toast } from "@/lib/toast";
import type { Wording } from "@/lib/wording";

type DeleteConfirm = NonNullable<Extract<DeleteClassResult, { ok: false }>["confirm"]>;

const plural = (count: number, one: string, many: string) =>
  `${formatNumber(count)} ${count === 1 ? one : many}`;

/** "40 enrolments and 600 marks", leaving out zeros. */
function describeDeleted(impact: ClassDeleteImpact) {
  const parts = [
    impact.students + impact.pastEnrollments
      ? plural(impact.students + impact.pastEnrollments, "enrolment", "enrolments")
      : null,
    impact.marks ? plural(impact.marks, "mark", "marks") : null,
    impact.reportNotes ? plural(impact.reportNotes, "report-card note", "report-card notes") : null,
    impact.lessons ? plural(impact.lessons, "lesson", "lessons") : null,
  ].filter((part): part is string => part !== null);

  return parts.length < 2
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * Deletes a class for good (2026-12-11): administrators and System Monitors,
 * current or later school years only. Opening it asks the server what would
 * go; the dialog shows the counts and asks for the class's name, and the
 * server deletes only on those same counts (lib/class-delete.ts). Afterwards
 * it goes back to the Students overview, since this page no longer exists.
 */
export function DeleteClassDialog({
  schoolId,
  classId,
  className,
  wording: w,
}: {
  schoolId: string;
  classId: string;
  className: string;
  wording: Wording;
}) {
  const router = useRouter();
  const nameId = useId();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<DeleteConfirm | null>(null);
  const [typedName, setTypedName] = useState("");

  const nameMatches =
    confirm !== null && typedName.trim().toLowerCase() === confirm.className.trim().toLowerCase();

  /** Asks the server; with no confirmation it answers with the counts. */
  function ask(withConfirmation: boolean) {
    const formData = new FormData();
    formData.set("classId", classId);
    if (withConfirmation && confirm) {
      formData.set("confirmName", typedName);
      formData.set("confirmedImpact", confirm.impactKey);
    }

    startTransition(async () => {
      const result = await deleteClassAction(schoolId, formData);

      if (!result.ok) {
        if (result.confirm) {
          // The first answer is the warning itself, not an error.
          setFormError(withConfirmation ? result.error : null);
          setConfirm(result.confirm);
        } else {
          setFormError(result.error);
        }
        return;
      }

      const deleted = describeDeleted(result.deleted);
      toast.success(
        deleted ? `${result.className} deleted, with ${deleted}.` : `${result.className} deleted.`,
        { duration: deleted ? 10_000 : undefined },
      );
      setOpen(false);
      router.push(`/schools/${schoolId}/students`);
    });
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setFormError(null);
      setConfirm(null);
      setTypedName("");
      ask(false);
    }
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!nameMatches) return;
    setFormError(null);
    ask(true);
  }

  const impact = confirm?.impact;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="outline" />}>
        <Trash2 />
        Delete {w.class}
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {className}</DialogTitle>
          <DialogDescription>
            Deleting {w.aClass} cannot be undone. Only {w.classes} of the current
            school year, or a later one, can be deleted.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            {!confirm || !impact ? (
              pending ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Checking what would be deleted…
                </p>
              ) : null
            ) : (
              <div
                role="alert"
                className="space-y-3 rounded-lg border border-danger/40 bg-danger-soft px-3 py-3 text-sm"
              >
                <p className="font-semibold text-danger-strong">This permanently deletes:</p>
                <ul className="list-disc space-y-0.5 pl-5">
                  <li>
                    The {w.class} {confirm.className} ({confirm.yearName})
                  </li>
                  {impact.students ? (
                    <li>
                      The enrolment of {plural(impact.students, "student", "students")} in it now
                    </li>
                  ) : null}
                  {impact.pastEnrollments ? (
                    <li>{plural(impact.pastEnrollments, "past enrolment", "past enrolments")}</li>
                  ) : null}
                  {impact.marks ? (
                    <li>{plural(impact.marks, "student's mark", "students' marks")}, with their tests</li>
                  ) : null}
                  {impact.reportNotes ? (
                    <li>
                      {plural(impact.reportNotes, "report-card remark", "report-card remarks")} and
                      decisions
                    </li>
                  ) : null}
                  {impact.reassessments ? (
                    <li>{plural(impact.reassessments, "re-assessment", "re-assessments")}</li>
                  ) : null}
                  {impact.assignments ? (
                    <li>{plural(impact.assignments, "teaching post", "teaching posts")}, current and past</li>
                  ) : null}
                  {impact.lessons ? (
                    <li>{plural(impact.lessons, "timetable lesson", "timetable lessons")}</li>
                  ) : null}
                  {impact.classDeductions ? (
                    <li>
                      {plural(impact.classDeductions, "whole-class discipline entry", "whole-class discipline entries")}
                      {" "}(each student&apos;s points are kept)
                    </li>
                  ) : null}
                </ul>
                <p>
                  {impact.students
                    ? "Its students are kept and show as Not enrolled. "
                    : null}
                  Discipline records and permissions are kept.
                </p>
                <Field>
                  <FieldLabel htmlFor={nameId}>
                    Type <span className="font-semibold">{confirm.className}</span> to confirm
                  </FieldLabel>
                  <Input
                    id={nameId}
                    value={typedName}
                    onChange={(event) => setTypedName(event.target.value)}
                    autoComplete="off"
                    disabled={pending}
                  />
                </Field>
              </div>
            )}
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" variant="destructive" disabled={pending || !nameMatches}>
              {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
              Delete {w.class}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
