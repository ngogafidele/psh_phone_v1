// Relative imports, as workbook.ts, so the unit tests can build these under plain node.
import { formatMinute, WEEKDAYS, weekdayRange, type SchedulePlan } from "../bell-schedule.ts";
import { formatHours, weekGrid, weeklyMinutes, type GridRow } from "../timetable.ts";
import { SchoolCategory } from "../generated/prisma/enums.ts";
import { wordingFor, type Wording } from "../wording.ts";
import type { TableSheet } from "./workbook.ts";

/**
 * The Timetable's downloads (stage 3, 2026-12-06), as tables either format
 * can print (`downloadTable`):
 *
 * - a class's week as a grid: a row per period and break, a column per
 *   teaching day, each period's subject and teacher;
 * - a teacher's week as a list: a row per lesson, by day and time, since a
 *   teacher's classes may follow different bell schedules whose periods do
 *   not line up.
 */

export type ClassSheetLesson = {
  weekday: number;
  period: number;
  subject: { name: string };
  teacher: { name: string } | null;
};

const dayLabel = (weekday: number) => WEEKDAYS.find((entry) => entry.value === weekday)?.label ?? "";
const span = (start: number, end: number) => `${formatMinute(start)}–${formatMinute(end)}`;

/** Excel tab names must differ; two classes or teachers may share the first 31 characters. */
export function uniqueSheetNames(names: string[]) {
  const seen = new Map<string, number>();

  return names.map((name) => {
    const base = name.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 26) || "Sheet";
    const key = base.toLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    // Excel reserves "History" as a sheet name, and ExcelJS refuses it.
    if (count === 1 && key === "history") return `${base} (1)`;
    return count === 1 ? base : `${base} (${count})`;
  });
}

export function classTimetableSheet(options: {
  sheetName?: string;
  className: string;
  level: string;
  academicYearName: string;
  plan: SchedulePlan;
  lessons: ClassSheetLesson[];
  /** "6 Dec 2026, 14:05", formatted by the caller (formatDateTime), or null. */
  generated: string | null;
}): TableSheet<GridRow> {
  const { plan, lessons } = options;
  const { days, rows } = weekGrid(plan);
  const lessonAt = new Map(lessons.map((lesson) => [`${lesson.weekday}-${lesson.period}`, lesson]));

  const cellText = (row: GridRow, column: number) => {
    const cell = row.cells[column];

    if (!cell) {
      return "";
    }

    // Only on a day whose times differ from those in the row's label.
    const time = cell.start === row.start && cell.end === row.end ? "" : `\n${span(cell.start, cell.end)}`;

    if (cell.kind === "break") {
      return `${cell.name}${time}`;
    }

    const lesson = lessonAt.get(`${days[column]}-${cell.number}`);

    if (!lesson) {
      return `Free${time}`;
    }

    return `${lesson.subject.name}${lesson.teacher ? `\n${lesson.teacher.name}` : ""}${time}`;
  };

  return {
    name: options.sheetName ?? options.className,
    title: `${options.className} timetable`,
    // The class's name leads, as the PDF prints its first table under the
    // document's own heading instead of this title. One line, so the week
    // has room to fit a page.
    meta: [
      [
        options.className,
        options.level,
        options.academicYearName,
        `${plan.periodMinutes}-minute periods, ${weekdayRange(plan.teachingDays)}`,
        options.generated ? `generated ${options.generated}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
    ],
    columns: [
      {
        header: "Period",
        width: 16,
        wrap: true,
        value: (row) => `${row.label}\n${row.time}`,
      },
      ...days.map((weekday, column) => ({
        header: dayLabel(weekday),
        width: 22,
        wrap: true,
        value: (row: GridRow) => cellText(row, column),
      })),
    ],
    rows,
    footnote: lessons.length === 0 ? "No lessons placed yet." : null,
  };
}

export type TeacherSheetLesson = {
  weekday: number;
  period: number;
  startMinute: number;
  endMinute: number;
  className: string;
  subjectName: string;
};

export function teacherTimetableSheet(options: {
  sheetName?: string;
  teacherName: string;
  position: string;
  academicYearName: string;
  lessons: TeacherSheetLesson[];
  /** "6 Dec 2026, 14:05", formatted by the caller (formatDateTime), or null. */
  generated: string | null;
  /** The school's words for class and subject; General Education's by default. */
  wording?: Wording;
}): TableSheet<TeacherSheetLesson> {
  const w = options.wording ?? wordingFor({ category: SchoolCategory.GENERAL_EDUCATION });
  const lessons = [...options.lessons].sort(
    (a, b) => a.weekday - b.weekday || a.startMinute - b.startMinute || a.className.localeCompare(b.className),
  );
  const count = lessons.length;

  return {
    name: options.sheetName ?? options.teacherName,
    title: `${options.teacherName} timetable`,
    // The teacher's name leads, as for a class (see classTimetableSheet).
    meta: [
      `${options.teacherName} · ${options.position} · ${options.academicYearName}`,
      count === 0
        ? "No lessons"
        : `${count} ${count === 1 ? "lesson" : "lessons"} a week, ${formatHours(weeklyMinutes(lessons))} of teaching`,
      options.generated ? `Generated ${options.generated}` : null,
    ],
    columns: [
      { header: "Day", width: 12, value: (lesson) => dayLabel(lesson.weekday) },
      { header: "Time", width: 14, value: (lesson) => span(lesson.startMinute, lesson.endMinute) },
      { header: w.Class, width: 16, value: (lesson) => lesson.className },
      { header: w.Subject, width: 28, value: (lesson) => lesson.subjectName },
      { header: "Period", width: 8, format: "integer", value: (lesson) => lesson.period },
    ],
    rows: lessons,
    footnote: count === 0 ? "No lessons placed yet." : null,
  };
}
