"use client";

import { Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";

import { saveBellScheduleAction } from "@/app/schools/[schoolId]/(workspace)/timetable/actions";
import { Callout } from "@/components/shared/callout";
import { DayTimeline } from "@/components/timetable/day-timeline";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  BREAKS_MAX,
  dayEnd,
  formatMinute,
  parseMinute,
  PERIODS_MAX,
  WEEKDAYS,
  type DayPlan,
  type SchedulePlan,
} from "@/lib/bell-schedule";
import { bellScheduleSchema, problemsByPath } from "@/lib/schemas/timetable";
import { toast } from "@/lib/toast";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import type { Wording } from "@/lib/wording";

/**
 * A section's bell schedule, edited whole and saved whole (Timetable, stage
 * 1). Numbers are kept as typed and turned into a plan on each change, so the
 * preview follows the typing and the same schema as the action
 * (`bellScheduleSchema`) says what is wrong. Problems show after the first
 * Save, then live. The action decides again.
 */

type BreakDraft = { id: string; name: string; afterPeriod: string; minutes: string };
type DayDraft = { start: string; periods: string; breaks: BreakDraft[] };
type Draft = {
  periodMinutes: string;
  teachingDays: number[];
  usual: DayDraft;
  changed: Partial<Record<number, DayDraft>>;
};

function draftOfDay(day: DayPlan, idPrefix: string): DayDraft {
  return {
    start: formatMinute(day.startMinute),
    periods: String(day.periods),
    breaks: day.breaks.map((entry, index) => ({
      id: `${idPrefix}-${index}`,
      name: entry.name,
      afterPeriod: String(entry.afterPeriod),
      minutes: String(entry.minutes),
    })),
  };
}

function draftOf(plan: SchedulePlan): Draft {
  return {
    periodMinutes: String(plan.periodMinutes),
    teachingDays: [...plan.teachingDays],
    usual: draftOfDay(plan.usual, "usual"),
    changed: Object.fromEntries(
      plan.changedDays.map((entry) => [entry.weekday, draftOfDay(entry.day, `d${entry.weekday}`)]),
    ),
  };
}

/** A typed number; NaN when blank or not a number, which the schema refuses. */
function numberOf(value: string) {
  return value.trim() === "" ? Number.NaN : Number(value);
}

function dayOf(draft: DayDraft): DayPlan {
  return {
    startMinute: parseMinute(draft.start) ?? Number.NaN,
    periods: numberOf(draft.periods),
    breaks: draft.breaks.map((entry) => ({
      name: entry.name,
      afterPeriod: numberOf(entry.afterPeriod),
      minutes: numberOf(entry.minutes),
    })),
  };
}

/** The changed days the plan carries: teaching days only, in weekday order. */
function changedWeekdays(draft: Draft) {
  return [...draft.teachingDays]
    .sort((a, b) => a - b)
    .filter((weekday) => draft.changed[weekday] !== undefined);
}

function planOf(draft: Draft): SchedulePlan {
  return {
    periodMinutes: numberOf(draft.periodMinutes),
    teachingDays: [...draft.teachingDays].sort((a, b) => a - b),
    usual: dayOf(draft.usual),
    changedDays: changedWeekdays(draft).map((weekday) => ({
      weekday,
      day: dayOf(draft.changed[weekday]!),
    })),
  };
}

/** A day whose numbers are all whole, so its times can be shown. */
function previewable(periodMinutes: number, day: DayPlan) {
  return (
    Number.isInteger(periodMinutes) &&
    periodMinutes > 0 &&
    Number.isInteger(day.startMinute) &&
    Number.isInteger(day.periods) &&
    day.periods >= 1 &&
    day.periods <= PERIODS_MAX &&
    day.breaks.every((entry) => Number.isInteger(entry.afterPeriod) && Number.isInteger(entry.minutes))
  );
}

export function BellScheduleForm({
  schoolId,
  sectionKey,
  version: initialVersion,
  plan,
  backHref,
  wording: w,
}: {
  schoolId: string;
  sectionKey: string;
  version: string | null;
  plan: SchedulePlan;
  backHref: string;
  wording: Wording;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<Draft>(() => draftOf(plan));
  const [version, setVersion] = useState(initialVersion);
  const [dirty, setDirty] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const [serverProblems, setServerProblems] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ key: string; count: number; examples: string[] } | null>(null);
  const nextId = useRef(0);

  useUnsavedGuard(dirty, "Leave without saving the bell schedule?");

  const candidate = useMemo(() => planOf(draft), [draft]);
  const problems = useMemo(() => {
    const parsed = bellScheduleSchema.safeParse(candidate);
    return parsed.success ? {} : problemsByPath(parsed.error);
  }, [candidate]);
  const shown = showProblems ? { ...serverProblems, ...problems } : {};
  const problemCount = Object.keys(problems).length;

  function change(update: (current: Draft) => Draft) {
    setDraft((current) => update(current));
    setDirty(true);
    setServerProblems({});
  }

  function newId() {
    nextId.current += 1;
    return `new-${nextId.current}`;
  }

  function changeDay(weekday: number | null, update: (day: DayDraft) => DayDraft) {
    change((current) =>
      weekday === null
        ? { ...current, usual: update(current.usual) }
        : { ...current, changed: { ...current.changed, [weekday]: update(current.changed[weekday]!) } },
    );
  }

  function copyOfUsual(current: Draft): DayDraft {
    return {
      ...current.usual,
      breaks: current.usual.breaks.map((entry) => ({ ...entry, id: newId() })),
    };
  }

  function onSave(confirmKey: string | null = null) {
    setFormError(null);
    setShowProblems(true);

    const parsed = bellScheduleSchema.safeParse(candidate);

    if (!parsed.success) {
      setFormError("Check the highlighted fields.");
      return;
    }

    startTransition(async () => {
      const result = await saveBellScheduleAction(
        schoolId,
        sectionKey,
        version,
        parsed.data,
        confirmKey,
      ).catch(() => ({
        ok: false as const,
        error: "Not saved: the connection dropped. Your changes are kept; try again.",
        problems: undefined,
        confirm: undefined,
      }));

      if (!result.ok) {
        if (result.confirm) {
          // Not an error: the editor decides, with the lessons in front of them.
          setConfirming(result.confirm);
          return;
        }

        setConfirming(null);
        setFormError(result.error);
        setServerProblems(result.problems ?? {});
        return;
      }

      setConfirming(null);
      setVersion(result.version);
      setDirty(false);
      const lessons = [
        result.moved > 0 ? `${result.moved} ${result.moved === 1 ? "lesson" : "lessons"} moved to the new times` : null,
        result.removed > 0 ? `${result.removed} removed` : null,
      ].filter(Boolean);
      toast.success(lessons.length > 0 ? `Bell schedule saved: ${lessons.join(", ")}.` : "Bell schedule saved.");
      router.push(backHref);
      router.refresh();
    });
  }

  const periodMinutes = candidate.periodMinutes;
  const changedList = changedWeekdays(draft);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
      className="space-y-6"
    >
      {formError ? (
        <Callout tone="danger" role="alert">
          {formError}
        </Callout>
      ) : null}

      <section aria-labelledby="schedule-week" className="space-y-4 rounded-xl bg-card p-4 ring-1 ring-border sm:p-5">
        <h2 id="schedule-week" className="text-base font-semibold">
          The week
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={Boolean(shown.periodMinutes)}>
            <FieldLabel htmlFor="periodMinutes">Period length (minutes)</FieldLabel>
            <Input
              id="periodMinutes"
              type="number"
              inputMode="numeric"
              min={15}
              max={120}
              value={draft.periodMinutes}
              onChange={(event) => change((current) => ({ ...current, periodMinutes: event.target.value }))}
              aria-invalid={Boolean(shown.periodMinutes)}
              className="max-w-32"
            />
            <FieldDescription>The same every day for this section. From 15 to 120.</FieldDescription>
            <FieldError errors={shown.periodMinutes ? [{ message: shown.periodMinutes }] : undefined} />
          </Field>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Teaching days</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {WEEKDAYS.map((weekday) => (
                <label key={weekday.value} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={draft.teachingDays.includes(weekday.value)}
                    onCheckedChange={(checked) =>
                      change((current) => ({
                        ...current,
                        teachingDays:
                          checked === true
                            ? [...current.teachingDays, weekday.value].sort((a, b) => a - b)
                            : current.teachingDays.filter((day) => day !== weekday.value),
                      }))
                    }
                  />
                  {weekday.label}
                </label>
              ))}
            </div>
            {shown.teachingDays ? (
              <p role="alert" className="text-sm text-danger-strong">
                {shown.teachingDays}
              </p>
            ) : null}
          </fieldset>
        </div>
      </section>

      <DayEditor
        title="The usual day"
        description="Every teaching day follows it, unless you change a day below."
        idPrefix="usual"
        draft={draft.usual}
        plan={candidate.usual}
        periodMinutes={periodMinutes}
        problems={shown}
        problemPrefix="usual"
        onChange={(update) => changeDay(null, update)}
        newId={newId}
      />

      <section aria-labelledby="schedule-changed" className="space-y-4">
        <div>
          <h2 id="schedule-changed" className="text-base font-semibold">
            Days that run differently
          </h2>
          <p className="text-sm text-muted-foreground">
            Tick a day that starts at another time, has fewer periods or other breaks, such as a
            shorter Friday.
          </p>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {WEEKDAYS.filter((weekday) => draft.teachingDays.includes(weekday.value)).map((weekday) => (
            <label key={weekday.value} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={draft.changed[weekday.value] !== undefined}
                onCheckedChange={(checked) =>
                  change((current) => {
                    const changed = { ...current.changed };

                    if (checked === true) {
                      changed[weekday.value] = copyOfUsual(current);
                    } else {
                      delete changed[weekday.value];
                    }

                    return { ...current, changed };
                  })
                }
              />
              {weekday.label}
            </label>
          ))}
        </div>

        {changedList.map((weekday, index) => {
          const label = WEEKDAYS.find((entry) => entry.value === weekday)!.label;

          return (
            <DayEditor
              key={weekday}
              title={label}
              description="Starts as a copy of the usual day."
              idPrefix={`day-${weekday}`}
              draft={draft.changed[weekday]!}
              plan={candidate.changedDays[index].day}
              periodMinutes={periodMinutes}
              problems={shown}
              problemPrefix={`changedDays.${index}.day`}
              onChange={(update) => changeDay(weekday, update)}
              newId={newId}
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    change((current) => ({
                      ...current,
                      changed: { ...current.changed, [weekday]: copyOfUsual(current) },
                    }))
                  }
                >
                  <RotateCcw /> Reset to usual
                </Button>
              }
            />
          );
        })}
      </section>

      <div className="flex flex-wrap items-center justify-end gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {showProblems && problemCount > 0
            ? `${problemCount} ${problemCount === 1 ? "field needs" : "fields need"} correcting`
            : dirty
              ? "Unsaved changes"
              : ""}
        </p>
        <Button variant="outline" nativeButton={false} render={<Link href={backHref} />}>
          Cancel
        </Button>
        <Button type="submit" pending={pending} pendingLabel="Saving…">
          <Save /> Save bell schedule
        </Button>
      </div>

      <Dialog open={confirming !== null} onOpenChange={(open) => (open ? null : setConfirming(null))}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Remove {confirming?.count} {confirming?.count === 1 ? "lesson" : "lessons"}?
            </DialogTitle>
            <DialogDescription>
              With this bell schedule, {confirming?.count === 1 ? "this lesson's" : "these lessons'"} day or
              period no longer exists, so {confirming?.count === 1 ? "it comes" : "they come"} off the {w.class}
              timetables. Every other lesson moves to its period&apos;s new times.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-1 text-sm">
            {confirming?.examples.map((example) => (
              <li key={example}>{example}</li>
            ))}
            {confirming && confirming.count > confirming.examples.length ? (
              <li className="text-muted-foreground">
                and {confirming.count - confirming.examples.length} more
              </li>
            ) : null}
          </ul>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Keep editing</DialogClose>
            <Button
              type="button"
              variant="destructive"
              pending={pending}
              pendingLabel="Saving…"
              onClick={() => onSave(confirming?.key ?? null)}
            >
              Save and remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}

function DayEditor({
  title,
  description,
  idPrefix,
  draft,
  plan,
  periodMinutes,
  problems,
  problemPrefix,
  onChange,
  newId,
  action,
}: {
  title: string;
  description: string;
  idPrefix: string;
  draft: DayDraft;
  plan: DayPlan;
  periodMinutes: number;
  problems: Record<string, string>;
  problemPrefix: string;
  onChange: (update: (day: DayDraft) => DayDraft) => void;
  newId: () => string;
  action?: React.ReactNode;
}) {
  const problem = (key: string) => problems[`${problemPrefix}.${key}`];
  const periods = Number.isInteger(plan.periods) && plan.periods >= 2 ? plan.periods : 0;
  const canPreview = previewable(periodMinutes, plan);
  const breaksProblem = problem("breaks");

  function setBreak(id: string, field: keyof Omit<BreakDraft, "id">, value: string) {
    onChange((day) => ({
      ...day,
      breaks: day.breaks.map((entry) => (entry.id === id ? { ...entry, [field]: value } : entry)),
    }));
  }

  return (
    <section
      aria-labelledby={`${idPrefix}-title`}
      className="space-y-4 rounded-xl bg-card p-4 ring-1 ring-border sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={`${idPrefix}-title`} className="text-base font-semibold">
            {title}
          </h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {action}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:max-w-sm">
            <Field data-invalid={Boolean(problem("startMinute"))}>
              <FieldLabel htmlFor={`${idPrefix}-start`}>Starts at</FieldLabel>
              <Input
                id={`${idPrefix}-start`}
                type="time"
                step={60}
                value={draft.start}
                onChange={(event) => onChange((day) => ({ ...day, start: event.target.value }))}
                aria-invalid={Boolean(problem("startMinute"))}
              />
              <FieldError errors={problem("startMinute") ? [{ message: problem("startMinute") }] : undefined} />
            </Field>

            <Field data-invalid={Boolean(problem("periods"))}>
              <FieldLabel htmlFor={`${idPrefix}-periods`}>Periods</FieldLabel>
              <Input
                id={`${idPrefix}-periods`}
                type="number"
                inputMode="numeric"
                min={1}
                max={PERIODS_MAX}
                value={draft.periods}
                onChange={(event) => onChange((day) => ({ ...day, periods: event.target.value }))}
                aria-invalid={Boolean(problem("periods"))}
              />
              <FieldError errors={problem("periods") ? [{ message: problem("periods") }] : undefined} />
            </Field>
          </div>

          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">Breaks</legend>

            {draft.breaks.length === 0 ? (
              <p className="text-sm text-muted-foreground">No breaks on this day.</p>
            ) : (
              <>
              <div
                aria-hidden
                className="hidden gap-2 text-xs font-medium text-muted-foreground sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_6rem_2.25rem]"
              >
                <span>Name</span>
                <span>When</span>
                <span>Minutes</span>
              </div>
              <ul className="space-y-3">
                {draft.breaks.map((entry, index) => {
                  const key = (field: string) => `breaks.${index}.${field}`;
                  const rowProblems = ["name", "afterPeriod", "minutes"]
                    .map((field) => problem(key(field)))
                    .filter(Boolean);

                  return (
                    <li key={entry.id} className="space-y-1">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_6rem_auto] sm:items-end">
                        <Field data-invalid={Boolean(problem(key("name")))} className="col-span-2 sm:col-span-1">
                          <FieldLabel htmlFor={`${idPrefix}-b${entry.id}-name`} className="sm:sr-only">
                            Break name
                          </FieldLabel>
                          <Input
                            id={`${idPrefix}-b${entry.id}-name`}
                            value={entry.name}
                            maxLength={40}
                            placeholder="Lunch"
                            onChange={(event) => setBreak(entry.id, "name", event.target.value)}
                            aria-invalid={Boolean(problem(key("name")))}
                          />
                        </Field>
                        <Field data-invalid={Boolean(problem(key("afterPeriod")))}>
                          <FieldLabel htmlFor={`${idPrefix}-b${entry.id}-after`} className="sm:sr-only">
                            After period
                          </FieldLabel>
                          <NativeSelect
                            id={`${idPrefix}-b${entry.id}-after`}
                            value={entry.afterPeriod}
                            onChange={(event) => setBreak(entry.id, "afterPeriod", event.target.value)}
                            aria-invalid={Boolean(problem(key("afterPeriod")))}
                          >
                            {Array.from(
                              { length: Math.max(periods - 1, Number(entry.afterPeriod) || 1, 1) },
                              (_, i) => i + 1,
                            ).map((number) => (
                              <option key={number} value={String(number)}>
                                After period {number}
                              </option>
                            ))}
                          </NativeSelect>
                        </Field>
                        <Field data-invalid={Boolean(problem(key("minutes")))}>
                          <FieldLabel htmlFor={`${idPrefix}-b${entry.id}-minutes`} className="sm:sr-only">
                            Minutes
                          </FieldLabel>
                          <Input
                            id={`${idPrefix}-b${entry.id}-minutes`}
                            type="number"
                            inputMode="numeric"
                            min={5}
                            max={180}
                            value={entry.minutes}
                            onChange={(event) => setBreak(entry.id, "minutes", event.target.value)}
                            aria-invalid={Boolean(problem(key("minutes")))}
                          />
                        </Field>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${entry.name || "this break"}`}
                          onClick={() =>
                            onChange((day) => ({
                              ...day,
                              breaks: day.breaks.filter((candidate) => candidate.id !== entry.id),
                            }))
                          }
                        >
                          <Trash2 />
                        </Button>
                      </div>
                      {rowProblems.length > 0 ? (
                        <p role="alert" className="text-sm text-danger-strong">
                          {rowProblems.join(" ")}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              </>
            )}

            {breaksProblem ? (
              <p role="alert" className="text-sm text-danger-strong">
                {breaksProblem}
              </p>
            ) : null}

            {draft.breaks.length < BREAKS_MAX ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  onChange((day) => {
                    const taken = new Set(day.breaks.map((entry) => Number(entry.afterPeriod)));
                    const free =
                      Array.from({ length: Math.max(periods - 1, 1) }, (_, i) => i + 1).find(
                        (number) => !taken.has(number),
                      ) ?? 1;

                    return {
                      ...day,
                      breaks: [
                        ...day.breaks,
                        { id: newId(), name: "", afterPeriod: String(free), minutes: "20" },
                      ],
                    };
                  })
                }
              >
                <Plus /> Add a break
              </Button>
            ) : null}
          </fieldset>
        </div>

        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold">Preview</h3>
            {canPreview ? (
              <p className="text-xs text-muted-foreground tabular-nums">
                Ends at {formatMinute(dayEnd(periodMinutes, plan) % (24 * 60))}
              </p>
            ) : null}
          </div>
          {problem("end") ? (
            <p role="alert" className="text-sm text-danger-strong">
              {problem("end")}
            </p>
          ) : null}
          {canPreview ? (
            <DayTimeline periodMinutes={periodMinutes} day={plan} />
          ) : (
            <p className="text-sm text-muted-foreground">
              The times appear once the period length, start and periods are filled in.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
