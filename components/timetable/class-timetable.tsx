"use client";

import { Coffee, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import {
  removeLessonAction,
  saveLessonAction,
} from "@/app/schools/[schoolId]/(workspace)/timetable/actions";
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
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { dayFor, formatMinute, slotsOf, WEEKDAYS } from "@/lib/bell-schedule";
import type { ClassTimetable, TimetableLesson } from "@/lib/queries/timetable";
import { overlaps, placedBySubject } from "@/lib/timetable";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { Wording } from "@/lib/wording";

/**
 * A class's week (Timetable, stage 2): one column per teaching day from `lg`,
 * stacked days below, each listing its periods and breaks with their times
 * from the bell schedule. A period shows its lesson — subject, teacher — or
 * "Free". Editors open a period to place or change its lesson.
 *
 * Under the week, each subject's periods placed against its weekly target.
 */

const GRID_COLUMNS: Record<number, string> = {
  1: "lg:grid-cols-1",
  2: "lg:grid-cols-2",
  3: "lg:grid-cols-3",
  4: "lg:grid-cols-4",
  5: "lg:grid-cols-5",
  6: "lg:grid-cols-6",
};

type OpenSlot = { weekday: number; period: number; start: number; end: number; lesson: TimetableLesson | null };

export function ClassTimetableView({
  schoolId,
  data,
  canEdit,
  wording: w,
}: {
  schoolId: string;
  data: ClassTimetable;
  canEdit: boolean;
  wording: Wording;
}) {
  const plan = data.plan!;
  const [open, setOpen] = useState<OpenSlot | null>(null);
  const lessonAt = useMemo(
    () => new Map(data.lessons.map((lesson) => [`${lesson.weekday}-${lesson.period}`, lesson])),
    [data.lessons],
  );
  const days = [...plan.teachingDays].sort((a, b) => a - b);
  const placed = placedBySubject(data.lessons.map((lesson) => ({ subjectId: lesson.subject.id })));

  return (
    <div className="space-y-6">
      <section aria-label="The week" className={cn("grid gap-4", GRID_COLUMNS[days.length])}>
        {days.map((weekday) => {
          const day = dayFor(plan, weekday);
          const slots = slotsOf(plan.periodMinutes, day);
          const label = WEEKDAYS.find((entry) => entry.value === weekday)!.label;

          return (
            <div key={weekday} className="min-w-0 space-y-2">
              <h2 className="flex items-baseline justify-between gap-2 text-sm font-semibold">
                {label}
                <span className="text-xs font-normal text-muted-foreground tabular-nums">
                  {formatMinute(day.startMinute)}–{formatMinute(slots.at(-1)?.end ?? day.startMinute)}
                </span>
              </h2>
              <ol className="space-y-1.5">
                {slots.map((slot) => {
                  if (slot.kind === "break") {
                    return (
                      <li
                        key={`b${slot.start}`}
                        className="flex items-center justify-between gap-2 rounded-md bg-secondary/60 px-2.5 py-1 text-xs text-muted-foreground"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <Coffee aria-hidden className="size-3.5 shrink-0" />
                          <span className="truncate">{slot.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {formatMinute(slot.start)}–{formatMinute(slot.end)}
                        </span>
                      </li>
                    );
                  }

                  const lesson = lessonAt.get(`${weekday}-${slot.number}`) ?? null;
                  const content = (
                    <>
                      <span className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                        <span>Period {slot.number}</span>
                        <span className="tabular-nums">
                          {formatMinute(slot.start)}–{formatMinute(slot.end)}
                        </span>
                      </span>
                      {lesson ? (
                        <LessonText lesson={lesson} />
                      ) : (
                        <span className="flex items-center gap-1 text-sm text-muted-foreground">
                          {canEdit ? <Plus aria-hidden className="size-3.5" /> : null}
                          Free
                        </span>
                      )}
                    </>
                  );
                  const box = cn(
                    "block w-full rounded-lg px-2.5 py-2 text-left ring-1 ring-border",
                    lesson ? "bg-card" : "bg-transparent",
                  );

                  return (
                    <li key={`p${slot.number}`}>
                      {canEdit ? (
                        <button
                          type="button"
                          className={cn(
                            box,
                            "min-h-11 transition-colors outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring",
                          )}
                          aria-label={`${label} period ${slot.number}, ${formatMinute(slot.start)}: ${
                            lesson ? `${lesson.subject.name}${lesson.teacher ? `, ${lesson.teacher.name}` : ""}. Change` : "free. Add a lesson"
                          }`}
                          onClick={() =>
                            setOpen({ weekday, period: slot.number, start: slot.start, end: slot.end, lesson })
                          }
                        >
                          {content}
                        </button>
                      ) : (
                        <div className={box}>{content}</div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </section>

      <section aria-labelledby="weekly-subjects" className="space-y-2">
        <div>
          <h2 id="weekly-subjects" className="text-base font-semibold">
            {w.Subjects} this week
          </h2>
          <p className="text-sm text-muted-foreground">
            Periods placed, against each {w.subject}&apos;s periods a week where Studies sets one.
          </p>
        </div>
        {data.subjects.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {data.class.level} has no {w.subjects} yet. They are added under Studies.
          </p>
        ) : (
          <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
            {data.subjects.map((subject) => {
              const count = placed.get(subject.id) ?? 0;
              const target = subject.periodsPerWeek;
              const tone =
                target === null
                  ? "text-foreground"
                  : count === target
                    ? "text-success-strong"
                    : count > target
                      ? "text-danger-strong"
                      : "text-warning-strong";

              return (
                <li
                  key={subject.id}
                  className="flex items-baseline justify-between gap-3 border-b border-border py-1.5 text-sm"
                >
                  <span className="min-w-0 truncate">
                    {subject.name}
                    {subject.isActive ? null : (
                      <span className="text-muted-foreground"> (switched off)</span>
                    )}
                  </span>
                  <span className={cn("shrink-0 tabular-nums", tone)}>
                    {target === null ? count : `${count} of ${target}`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {open ? (
        <LessonDialog
          key={`${open.weekday}-${open.period}-${open.lesson?.version ?? "new"}`}
          schoolId={schoolId}
          data={data}
          slot={open}
          wording={w}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

function LessonText({ lesson }: { lesson: TimetableLesson }) {
  return (
    <>
      <span className="block truncate text-sm font-medium">
        {lesson.subject.name}
        {lesson.subject.isActive ? null : (
          <span className="font-normal text-muted-foreground"> (switched off)</span>
        )}
      </span>
      <span className="block truncate text-xs">
        {lesson.teacher ? (
          <>
            {lesson.teacher.name}
            {lesson.teacher.left ? (
              <span className="text-danger-strong"> · no longer at the school</span>
            ) : lesson.teacher.onLeave ? (
              <span className="text-warning-strong"> · on leave</span>
            ) : null}
          </>
        ) : (
          <span className="text-muted-foreground">No teacher yet</span>
        )}
      </span>
    </>
  );
}

function LessonDialog({
  schoolId,
  data,
  slot,
  wording: w,
  onClose,
}: {
  schoolId: string;
  data: ClassTimetable;
  slot: OpenSlot;
  wording: Wording;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const lesson = slot.lesson;
  const [subjectId, setSubjectId] = useState(lesson?.subject.id ?? "");
  const [teacherId, setTeacherId] = useState(lesson?.teacher?.id ?? "");
  const [teacherTouched, setTeacherTouched] = useState(Boolean(lesson));

  const dayLabel = WEEKDAYS.find((entry) => entry.value === slot.weekday)!.label;
  // Subjects to offer: the level's offered ones, and this lesson's own.
  const subjects = data.subjects.filter((subject) => subject.isActive || subject.id === lesson?.subject.id);
  const subject = data.subjects.find((entry) => entry.id === subjectId) ?? null;

  /** Where each teacher already is at this time, in another class. */
  const busy = useMemo(() => {
    const where = new Map<string, string>();
    for (const booking of data.bookings) {
      if (
        booking.weekday === slot.weekday &&
        overlaps({ start: booking.startMinute, end: booking.endMinute }, { start: slot.start, end: slot.end })
      ) {
        where.set(booking.staffMemberId, booking.className);
      }
    }
    return where;
  }, [data.bookings, slot]);

  const suggested = (id: string) => {
    const choice = data.subjects.find((entry) => entry.id === id);
    return choice?.levelTeacherId ?? data.postsBySubject[id]?.[0] ?? "";
  };

  // Teachers grouped as the DOS thinks of them: this subject's teacher on the
  // level, staff posted to the class for it, then everyone else who teaches.
  const teachers = data.teachers.filter((teacher) => teacher.eligible || teacher.id === lesson?.teacher?.id);
  const levelTeacher = subject?.levelTeacherId ?? null;
  const posted = new Set(subject ? (data.postsBySubject[subject.id] ?? []) : []);
  const groups = [
    {
      label: subject ? `Teaches ${subject.name} in ${data.class.level}` : null,
      members: teachers.filter((teacher) => teacher.id === levelTeacher),
    },
    {
      label: subject ? `Posted to ${data.class.name} for ${subject.name}` : null,
      members: teachers.filter((teacher) => teacher.id !== levelTeacher && posted.has(teacher.id)),
    },
    {
      label: "Other teaching staff",
      members: teachers.filter((teacher) => teacher.id !== levelTeacher && !posted.has(teacher.id)),
    },
  ].filter((group) => group.members.length > 0);

  const optionLabel = (teacher: (typeof teachers)[number]) => {
    const where = busy.get(teacher.id);
    const notes = [
      teacher.position,
      where && teacher.id !== lesson?.teacher?.id ? `busy: ${where}` : null,
      !teacher.eligible ? "no longer teaching here" : null,
    ].filter(Boolean);
    return `${teacher.name} (${notes.join(", ")})`;
  };

  function save() {
    setError(null);

    if (!subjectId) {
      setError(`Choose ${w.aSubject}.`);
      return;
    }

    startTransition(async () => {
      const result = await saveLessonAction(schoolId, data.class.id, {
        weekday: slot.weekday,
        period: slot.period,
        subjectId,
        staffMemberId: teacherId || null,
        version: lesson?.version ?? null,
      }).catch(() => ({ ok: false as const, error: "Not saved: the connection dropped. Try again." }));

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success(lesson ? "Lesson changed." : "Lesson added.");
      onClose();
      router.refresh();
    });
  }

  function remove() {
    if (!lesson) return;
    setError(null);

    startTransition(async () => {
      const result = await removeLessonAction(
        schoolId,
        data.class.id,
        slot.weekday,
        slot.period,
        lesson.version,
      ).catch(() => ({ ok: false as const, error: "Not removed: the connection dropped. Try again." }));

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success("Lesson removed.");
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {dayLabel}, period {slot.period}
          </DialogTitle>
          <DialogDescription>
            {data.class.name}, {formatMinute(slot.start)}–{formatMinute(slot.end)}.
          </DialogDescription>
        </DialogHeader>

        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
          className="space-y-4"
        >
          {error ? (
            <Callout tone="danger" role="alert">
              {error}
            </Callout>
          ) : null}

          <Field>
            <FieldLabel htmlFor="lesson-subject">{w.Subject}</FieldLabel>
            <NativeSelect
              id="lesson-subject"
              value={subjectId}
              onChange={(event) => {
                const next = event.target.value;
                setSubjectId(next);
                // Until the editor picks a teacher, follow the subject's own.
                if (!teacherTouched) setTeacherId(suggested(next));
              }}
            >
              <option value="" disabled>
                Choose {w.aSubject}
              </option>
              {subjects.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                  {entry.code ? ` (${entry.code})` : ""}
                  {entry.isActive ? "" : " — switched off"}
                </option>
              ))}
            </NativeSelect>
            {subjects.length === 0 ? (
              <FieldDescription>{data.class.level} has no {w.subjects} yet. Add them under Studies.</FieldDescription>
            ) : null}
          </Field>

          <Field>
            <FieldLabel htmlFor="lesson-teacher">
              Teacher <span className="text-muted-foreground">(optional)</span>
            </FieldLabel>
            <NativeSelect
              id="lesson-teacher"
              value={teacherId}
              onChange={(event) => {
                setTeacherId(event.target.value);
                setTeacherTouched(true);
              }}
            >
              <option value="">No teacher yet</option>
              {groups.map((group) => (
                <optgroup key={group.label ?? "all"} label={group.label ?? ""}>
                  {group.members.map((teacher) => (
                    <option
                      key={teacher.id}
                      value={teacher.id}
                      disabled={busy.has(teacher.id) && teacher.id !== lesson?.teacher?.id}
                    >
                      {optionLabel(teacher)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </NativeSelect>
            <FieldDescription>
              A teacher already teaching another {w.class} at this time cannot be chosen.
            </FieldDescription>
          </Field>

          <DialogFooter className="sm:justify-between">
            {lesson ? (
              <Button type="button" variant="ghost" className="text-danger-strong" disabled={pending} onClick={remove}>
                <Trash2 /> Remove lesson
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
              <Button type="submit" pending={pending} pendingLabel="Saving…">
                {lesson ? "Save" : "Add lesson"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
