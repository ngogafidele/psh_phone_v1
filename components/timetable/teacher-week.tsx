import Link from "next/link";

import { formatMinute, WEEKDAYS } from "@/lib/bell-schedule";
import type { TeacherLesson } from "@/lib/queries/timetable";
import { cn } from "@/lib/utils";

/**
 * A teacher's week (Timetable, stage 3): one column per day from `lg`,
 * stacked below, each day's lessons by time. Not a period grid: a teacher's
 * classes may follow different bell schedules, whose periods do not line up.
 * Monday to Friday always; Saturday when they teach then.
 */

const GRID_COLUMNS: Record<number, string> = {
  5: "lg:grid-cols-5",
  6: "lg:grid-cols-6",
};

export function TeacherWeek({ schoolId, lessons }: { schoolId: string; lessons: TeacherLesson[] }) {
  const days = WEEKDAYS.filter(
    (day) => day.value <= 5 || lessons.some((lesson) => lesson.weekday === day.value),
  );

  return (
    <section aria-label="The week" className={cn("grid gap-4", GRID_COLUMNS[days.length])}>
      {days.map((day) => {
        const today = lessons
          .filter((lesson) => lesson.weekday === day.value)
          .sort((a, b) => a.startMinute - b.startMinute);

        return (
          <div key={day.value} className="min-w-0 space-y-2">
            <h2 className="flex items-baseline justify-between gap-2 text-sm font-semibold">
              {day.label}
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {today.length === 0 ? "No lessons" : `${today.length} ${today.length === 1 ? "lesson" : "lessons"}`}
              </span>
            </h2>
            {today.length === 0 ? null : (
              <ol className="space-y-1.5">
                {today.map((lesson) => (
                  <li key={lesson.id}>
                    <Link
                      href={`/schools/${schoolId}/timetable/classes/${lesson.classId}`}
                      className="block min-h-11 rounded-lg bg-card px-2.5 py-2 ring-1 ring-border transition-colors outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                        <span className="tabular-nums">
                          {formatMinute(lesson.startMinute)}–{formatMinute(lesson.endMinute)}
                        </span>
                        <span>Period {lesson.period}</span>
                      </span>
                      <span className="block truncate text-sm font-medium">{lesson.className}</span>
                      <span className="block truncate text-xs">{lesson.subjectName}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </div>
        );
      })}
    </section>
  );
}
