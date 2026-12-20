"use client";

import { Check, Search, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  enrollExistingStudentAction,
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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Wording } from "@/lib/wording";

export type ExistingStudentOption = {
  id: string;
  studentNumber: string;
  name: string;
  currentClass: string | null;
};

/** How many matches the picker lists at once; typing narrows the rest. */
const SHOWN = 30;

/**
 * Puts a student who already exists at this school into this class.
 *
 * Enrolment only — registering a student happens on the roster at
 * /students/list. Keeping the two apart is what stops the same child being
 * entered twice under two records just because someone was standing on a class
 * page at the time.
 *
 * The candidate list is everyone not already in this class, so it includes both
 * students sitting in another class (this moves them) and students with no
 * class at all (this is their first placement). A school can have 2,000, so the
 * picker is a search box over them rather than one long select (CR-03), and
 * choosing someone from another class says plainly that they move (CR-04).
 */
export function EnrollStudentDialog({
  schoolId,
  classId,
  className,
  students,
  full,
  wording,
}: {
  schoolId: string;
  classId: string;
  className: string;
  students: ExistingStudentOption[];
  /** Set when the class is known to be at capacity (CR-02). */
  full?: { count: number; capacity: number };
  wording: Wording;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const ids = useId();

  const selected = students.find((student) => student.id === selectedId) ?? null;

  const matches = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

    if (tokens.length === 0) return students;

    return students.filter((student) => {
      const haystack = `${student.name} ${student.studentNumber}`.toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [students, query]);

  const shown = matches.slice(0, SHOWN);

  function reset() {
    setErrors({});
    setFormError(null);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    reset();

    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      const result: ActionResult = await enrollExistingStudentAction(
        schoolId,
        classId,
        formData,
      );

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(
        selected?.currentClass
          ? `${selected.name} moved to ${className}.`
          : `Student enrolled in ${className}.`,
      );
      setOpen(false);
      reset();
      setQuery("");
      setSelectedId(null);
      router.refresh();
    });
  }

  const submitLabel = selected?.currentClass ? `Move to ${className}` : "Enrol student";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // A request in flight finishes before the dialog can close.
        if (pending) return;
        setOpen(next);
        if (!next) {
          reset();
          setQuery("");
          setSelectedId(null);
        }
      }}
    >
      <DialogTrigger
        render={
          <Button>
            <UserPlus /> Enrol student
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enrol a student in {className}</DialogTitle>
          <DialogDescription>
            Choose a student already registered at this school. To add someone
            new, register them on the students list first.
          </DialogDescription>
        </DialogHeader>

        {full ? (
          <Callout tone="warning">
            {className} is full: {formatNumber(full.count)} of{" "}
            {formatNumber(full.capacity)} places are taken. Raise its capacity
            with Edit {wording.class} before enrolling anyone else.
          </Callout>
        ) : null}

        {students.length === 0 ? (
          <div className="space-y-4 py-4 text-center">
            <p className="text-sm text-muted-foreground">
              Every student at this school is already in {className}.
            </p>
            <Button
              variant="outline"
              // Rendered as an <a>, so Base UI needs telling it is not a button.
              nativeButton={false}
              render={<Link href={`/schools/${schoolId}/students/list`} />}
            >
              Go to students list
            </Button>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            <input type="hidden" name="studentId" value={selectedId ?? ""} />

            <Field data-invalid={Boolean(errors.studentId)}>
              <FieldLabel htmlFor={`${ids}-search`}>Student</FieldLabel>
              <div className="relative">
                <Search
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  id={`${ids}-search`}
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search by name or student ID"
                  autoComplete="off"
                  aria-controls={`${ids}-list`}
                  aria-describedby={`${ids}-count`}
                  className="pl-9"
                />
              </div>
              <p id={`${ids}-count`} className="text-xs text-muted-foreground" aria-live="polite">
                {matches.length === 0
                  ? "No student matches that search."
                  : matches.length > SHOWN
                    ? `Showing ${SHOWN} of ${formatNumber(matches.length)}. Type more of the name to narrow it.`
                    : `${formatNumber(matches.length)} ${matches.length === 1 ? "student" : "students"}`}
              </p>

              {shown.length > 0 ? (
                <ul
                  id={`${ids}-list`}
                  role="radiogroup"
                  aria-label="Students to enrol"
                  className="max-h-64 divide-y divide-border overflow-y-auto overscroll-contain rounded-lg border border-input"
                >
                  {shown.map((student) => {
                    const checked = student.id === selectedId;

                    return (
                      <li key={student.id}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={checked}
                          onClick={() => setSelectedId(student.id)}
                          className={cn(
                            "flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors outline-none hover:bg-muted focus-visible:bg-primary-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                            checked && "bg-primary-soft",
                          )}
                        >
                          <span
                            aria-hidden
                            className={cn(
                              "flex size-5 shrink-0 items-center justify-center rounded-full border",
                              checked ? "border-primary bg-primary text-primary-foreground" : "border-input",
                            )}
                          >
                            {checked ? <Check className="size-3.5" /> : null}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium break-words">{student.name}</span>
                            <span className="block text-xs text-muted-foreground">
                              <span className="font-mono">{student.studentNumber}</span>
                              {" · "}
                              {student.currentClass ? `in ${student.currentClass}` : "not enrolled"}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              <FieldError
                errors={errors.studentId?.map((message) => ({ message }))}
              />
            </Field>

            {selected?.currentClass ? (
              <Callout tone="warning">
                This moves {selected.name} from {selected.currentClass} to{" "}
                {className}. Their {selected.currentClass} enrolment is ended and
                kept as history.
              </Callout>
            ) : (
              <p className="text-sm text-muted-foreground">
                A student already in another {wording.class} has that enrolment ended and
                a new one started here. The previous enrolment is kept as
                history.
              </p>
            )}

            {formError ? (
              // By the button that was pressed, so it is seen (SA-01's rule).
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            <DialogFooter>
              <DialogClose
                render={<Button type="button" variant="outline" disabled={pending} />}
              >
                Cancel
              </DialogClose>
              <Button
                type="submit"
                disabled={!selected || Boolean(full)}
                pending={pending}
                pendingLabel={selected?.currentClass ? "Moving…" : "Enrolling…"}
              >
                <UserPlus />
                {submitLabel}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
