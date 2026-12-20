"use client";

import { CalendarCheck, CalendarPlus, ChevronRight, Pencil, Save, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  createNextAcademicYearAction,
  makeTermCurrentAction,
  updateTermDatesAction,
} from "@/app/schools/[schoolId]/(workspace)/settings/actions";
import { DateInput } from "@/components/shared/date-input";
import { Callout } from "@/components/shared/callout";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { ResponsiveTable } from "@/components/shared/responsive-table";
import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";
import { formatDate } from "@/lib/format";
import type { CalendarTerm, CalendarYear, SchoolCalendar } from "@/lib/queries/settings";
import { termDatesSchema } from "@/lib/schemas/calendar";
import type { Wording } from "@/lib/wording";

/**
 * The school's academic years and terms (Settings, 2026-11-09), newest first.
 *
 * Make current moves the school to a term of its current year or of a later
 * one; a later year's dialog says what changes. Earlier years are shown for
 * reference only. Create next academic year adds the year after the newest,
 * not current, so its classes can be prepared before the school moves to it.
 */
export function AcademicCalendar({
  schoolId,
  calendar,
  wording,
}: {
  schoolId: string;
  calendar: SchoolCalendar;
  wording: Wording;
}) {
  const currentYear = calendar.years.find((year) => year.isCurrent) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {currentYear
            ? `The school is on ${currentYear.name}. Every page, roster and new student ID follows the current term and its year.`
            : "No academic year is marked current yet."}
        </p>
        <CreateNextYearButton schoolId={schoolId} next={calendar.next} />
      </div>

      {calendar.years.map((year) =>
        year.isPast ? (
          // Finished years stay on record, folded to one line (SE-05).
          <details key={year.id} className="group rounded-xl ring-1 ring-border">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <ChevronRight
                className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none"
                aria-hidden
              />
              <span className="font-semibold">{year.name}</span>
              <span className="text-muted-foreground">· Finished · {dates(year)}</span>
            </summary>
            <div className="p-2 pt-0">
              <YearCard schoolId={schoolId} year={year} currentYear={currentYear} wording={wording} />
            </div>
          </details>
        ) : (
          <YearCard key={year.id} schoolId={schoolId} year={year} currentYear={currentYear} wording={wording} />
        ),
      )}
    </div>
  );
}

function dates(item: { startDate: Date; endDate: Date }) {
  return `${formatDate(item.startDate)} – ${formatDate(item.endDate)}`;
}

function YearCard({
  schoolId,
  year,
  currentYear,
  wording: w,
}: {
  schoolId: string;
  year: CalendarYear;
  currentYear: CalendarYear | null;
  wording: Wording;
}) {
  const isNext = !year.isCurrent && !year.isPast;

  return (
    <Card className="gap-0 py-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-3">
        <h3 className="font-semibold tracking-tight">{year.name}</h3>
        {year.isCurrent ? (
          <StatusBadge tone="success">
            Current year
          </StatusBadge>
        ) : isNext ? (
          <StatusBadge tone="info">
            Next year
          </StatusBadge>
        ) : (
          <StatusBadge tone="neutral">
            Finished
          </StatusBadge>
        )}
        <span className="text-sm text-muted-foreground">
          {dates(year)} · {year.classCount} {year.classCount === 1 ? w.class : w.classes}
        </span>
      </div>

      {/* Terms as cards on a phone, Edit dates and Make current in view (SE-02). */}
      <ResponsiveTable
        label={`Terms of ${year.name}`}
        rows={year.terms}
        rowKey={(term) => term.id}
        className="p-2 md:p-0"
        columns={[
          { key: "term", header: "Term", card: "title", cell: (term) => term.name },
          {
            key: "status",
            header: "Status",
            card: "badge",
            cell: (term) =>
              term.isCurrent ? <StatusBadge tone="success">Current term</StatusBadge> : null,
          },
          {
            key: "dates",
            header: "Dates",
            card: "meta",
            className: "whitespace-nowrap",
            cell: (term) => dates(term),
          },
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            card: "actions",
            cell: (term) =>
              !year.isPast ? (
                <div className="flex flex-wrap gap-2 md:justify-end">
                  <EditDatesButton schoolId={schoolId} term={term} year={year} />
                  {!term.isCurrent ? (
                    <MakeCurrentButton
                      schoolId={schoolId}
                      term={term}
                      year={year}
                      currentYear={currentYear}
                      wording={w}
                    />
                  ) : null}
                </div>
              ) : null,
          },
        ]}
      />
    </Card>
  );
}

function MakeCurrentButton({
  schoolId,
  term,
  year,
  currentYear,
  wording: w,
}: {
  schoolId: string;
  term: CalendarTerm;
  year: CalendarYear;
  currentYear: CalendarYear | null;
  wording: Wording;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const changesYear = currentYear !== null && currentYear.id !== year.id;

  function confirm() {
    setError(null);
    startTransition(async () => {
      const result = await makeTermCurrentAction(schoolId, term.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(result.message);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <CalendarCheck /> Make current
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {changesYear ? `Move the school to ${year.name}?` : `Make ${term.name} the current term?`}
          </DialogTitle>
          <DialogDescription>
            {changesYear
              ? `${term.name} of ${year.name} (${dates(term)}) becomes the current term, and ${year.name} the current year.`
              : `Discipline scores start again at ${DISCIPLINE_STARTING_POINTS} for ${term.name}. Nothing recorded in other terms changes.`}
          </DialogDescription>
        </DialogHeader>

        {changesYear ? (
          <div className="space-y-3 text-sm">
            {year.classCount === 0 ? (
              <div className="flex gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-warning-strong">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                <p>
                  {year.name} has no {w.classes} yet, so every student will show as not enrolled. You can create
                  its {w.classes} first under Students, choosing {year.name} as the academic year.
                </p>
              </div>
            ) : (
              <p>
                {year.name} has {year.classCount} {year.classCount === 1 ? w.class : w.classes} ready. Students
                are on its rosters only once enrolled in them.
              </p>
            )}
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Staff posts and {w.subject} teachers are kept per year: set them again for {year.name}.</li>
              <li>New student IDs will carry {year.startDate.getUTCFullYear()}.</li>
              <li>
                {currentYear!.name} keeps its {w.classes}, marks, discipline and report cards, but the school cannot
                go back to it as its current year.
              </li>
            </ul>
          </div>
        ) : null}

        {error ? (
          <Callout tone="danger" role="alert">
            {error}
          </Callout>
        ) : null}

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>Cancel</DialogClose>
          <Button type="button" onClick={confirm} pending={pending} pendingLabel="Switching…">
            <CalendarCheck />
            {changesYear ? `Move to ${year.name}` : "Make current"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "YYYY-MM-DD" for a date stored at UTC midnight. */
const iso = (date: Date) => date.toISOString().slice(0, 10);

/**
 * A term's start and end. Holidays between terms are allowed; the dialog
 * names the neighbouring terms' dates and says what a day no term covers
 * means. The action checks the year, the order and what is already recorded.
 */
function EditDatesButton({ schoolId, term, year }: { schoolId: string; term: CalendarTerm; year: CalendarYear }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const index = year.terms.findIndex((candidate) => candidate.id === term.id);
  const before = year.terms[index - 1] ?? null;
  const after = year.terms[index + 1] ?? null;
  const ids = { start: `term-start-${term.id}`, end: `term-end-${term.id}` };

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setErrors({});

    const formData = new FormData(event.currentTarget);
    const parsed = termDatesSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      const result = await updateTermDatesAction(schoolId, term.id, formData);
      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }
      toast.success(result.message);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setFormError(null);
          setErrors({});
        }
      }}
    >
      <DialogTrigger render={<Button variant="ghost" size="sm" aria-label={`Edit dates of ${term.name}, ${year.name}`} />}>
        <Pencil /> Edit dates
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {term.name} dates, {year.name}
          </DialogTitle>
          <DialogDescription>
            Between terms there may be holidays, but violations and staff attendance cannot be recorded on a day
            no term covers.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.startDate)}>
                <FieldLabel htmlFor={ids.start}>Starts</FieldLabel>
                <DateInput
                  id={ids.start}
                  name="startDate"
                  defaultValue={iso(term.startDate)}
                  min={iso(year.startDate)}
                  max={iso(year.endDate)}
                  aria-invalid={Boolean(errors.startDate)}
                />
                <FieldError errors={errors.startDate?.map((message) => ({ message }))} />
              </Field>
              <Field data-invalid={Boolean(errors.endDate)}>
                <FieldLabel htmlFor={ids.end}>Ends</FieldLabel>
                <DateInput
                  id={ids.end}
                  name="endDate"
                  defaultValue={iso(term.endDate)}
                  min={iso(year.startDate)}
                  max={iso(year.endDate)}
                  aria-invalid={Boolean(errors.endDate)}
                />
                <FieldError errors={errors.endDate?.map((message) => ({ message }))} />
              </Field>
            </div>

            <FieldDescription>
              {before ? `${before.name} ends ${formatDate(before.endDate)}. ` : `${year.name} starts ${formatDate(year.startDate)}. `}
              {after ? `${after.name} starts ${formatDate(after.startDate)}.` : `${year.name} ends ${formatDate(year.endDate)}.`}{" "}
              Who is on the term&apos;s mark sheets and report cards follows its dates.
            </FieldDescription>
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>Cancel</DialogClose>
            <Button type="submit" pending={pending} pendingLabel="Saving…">
              <Save />
              Save dates
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CreateNextYearButton({ schoolId, next }: { schoolId: string; next: SchoolCalendar["next"] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!next.ok) {
    return (
      <div className="flex flex-col items-start gap-1 sm:items-end">
        <Button variant="outline" disabled>
          <CalendarPlus /> Create next academic year
        </Button>
        <p className="max-w-sm text-xs text-muted-foreground sm:text-right">{next.reason}</p>
      </div>
    );
  }

  function confirm() {
    setError(null);
    startTransition(async () => {
      const result = await createNextAcademicYearAction(schoolId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(result.message);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) setError(null);
      }}
    >
      <DialogTrigger render={<Button variant="outline" />}>
        <CalendarPlus /> Create next academic year
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create {next.name}?</DialogTitle>
          <DialogDescription>
            It is added with three terms, and nothing changes for the school until you make one of them current.
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-1 text-sm">
          {next.terms.map((term) => (
            <li key={term.id} className="flex justify-between gap-4">
              <span className="font-medium">{term.name}</span>
              <span className="text-muted-foreground">{dates(term)}</span>
            </li>
          ))}
        </ul>

        {error ? (
          <Callout tone="danger" role="alert">
            {error}
          </Callout>
        ) : null}

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>Cancel</DialogClose>
          <Button type="button" onClick={confirm} pending={pending} pendingLabel="Creating…">
            <CalendarPlus />
            Create {next.name}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
