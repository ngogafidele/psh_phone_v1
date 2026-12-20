// Relative rather than the "@/" alias so this pure module can also be imported
// by the verification script and the unit tests, which run under plain node.
import { NURSERY_LEVELS, PRIMARY_LEVELS, SECONDARY_LEVELS, type SchoolLevels } from "./academic-levels.ts";
import {
  dayFor,
  formatMinute,
  scheduleSections,
  slotsOf,
  WEEKDAYS,
  type SchedulePlan,
  type ScheduleSection,
} from "./bell-schedule.ts";
import { SchoolSection } from "./generated/prisma/enums.ts";

/**
 * Class timetables (Timetable, stage 2, 2026-12-06): which subject, and which
 * teacher, a class has in each period of its week.
 *
 * A lesson keeps the start and end its period had when it was placed, copied
 * from the bell schedule, so the database can refuse a teacher booked twice
 * at once by comparing clock times — across sections, whose periods do not
 * line up. When a bell schedule changes, its lessons are moved to their
 * periods' new times (`retime`), and lessons whose period no longer exists
 * are removed, after the editor confirms.
 */

const SECTION_LEVELS: Record<SchoolSection, string[]> = {
  [SchoolSection.NURSERY]: NURSERY_LEVELS,
  [SchoolSection.PRIMARY]: PRIMARY_LEVELS,
  [SchoolSection.SECONDARY]: SECONDARY_LEVELS,
};

/**
 * The bell schedule a class at this level follows: its section's, or the
 * school's only one. Null for a level no schedule covers (a level the school
 * no longer teaches).
 */
export function scheduleSectionForLevel(level: string, school: SchoolLevels): ScheduleSection | null {
  const sections = scheduleSections(school);

  if (sections.length === 1) {
    const only = sections[0];
    return only.section === null || SECTION_LEVELS[only.section].includes(level) ? only : null;
  }

  return sections.find((entry) => entry.section !== null && SECTION_LEVELS[entry.section].includes(level)) ?? null;
}

/** The levels a schedule covers, or null for "every level" (TVET). */
export function levelsOfSection(section: SchoolSection | null): string[] | null {
  return section === null ? null : SECTION_LEVELS[section];
}

/** When a period falls on a weekday, or null if it has no such period that day. */
export function periodTime(plan: SchedulePlan, weekday: number, period: number) {
  if (!plan.teachingDays.includes(weekday)) {
    return null;
  }

  const day = dayFor(plan, weekday);

  if (!Number.isInteger(period) || period < 1 || period > day.periods) {
    return null;
  }

  const breaksBefore = day.breaks
    .filter((entry) => entry.afterPeriod < period)
    .reduce((sum, entry) => sum + entry.minutes, 0);
  const start = day.startMinute + (period - 1) * plan.periodMinutes + breaksBefore;

  return { start, end: start + plan.periodMinutes };
}

export type PlacedLesson = {
  id: string;
  weekday: number;
  period: number;
  startMinute: number;
  endMinute: number;
};

/**
 * What a new bell schedule does to the lessons placed under the old one:
 * each kept lesson with its period's new times (and whether they changed),
 * and the lessons whose day or period no longer exists.
 */
export function retime<T extends PlacedLesson>(lessons: T[], plan: SchedulePlan) {
  const kept: (T & { newStart: number; newEnd: number; moved: boolean })[] = [];
  const removed: T[] = [];

  for (const lesson of lessons) {
    const time = periodTime(plan, lesson.weekday, lesson.period);

    if (!time) {
      removed.push(lesson);
    } else {
      kept.push({
        ...lesson,
        newStart: time.start,
        newEnd: time.end,
        moved: time.start !== lesson.startMinute || time.end !== lesson.endMinute,
      });
    }
  }

  return { kept, removed };
}

export type TeacherBooking = {
  id: string;
  staffMemberId: string;
  weekday: number;
  startMinute: number;
  endMinute: number;
};

/**
 * The first teacher booked twice at once, as the database would refuse it
 * (TimetableEntry_no_teacher_clash): the same teacher, the same weekday, and
 * times that overlap. Touching is fine: 08:00-08:40 then 08:40-09:20.
 */
export function findClash<T extends TeacherBooking>(bookings: T[]): [T, T] | null {
  const byTeacherDay = new Map<string, T[]>();

  for (const booking of bookings) {
    const key = `${booking.staffMemberId}|${booking.weekday}`;
    const list = byTeacherDay.get(key) ?? [];
    list.push(booking);
    byTeacherDay.set(key, list);
  }

  for (const list of byTeacherDay.values()) {
    const sorted = [...list].sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);

    for (let index = 1; index < sorted.length; index += 1) {
      if (sorted[index].startMinute < sorted[index - 1].endMinute) {
        return [sorted[index - 1], sorted[index]];
      }
    }
  }

  return null;
}

/** "Tue 08:20–09:10": a lesson's day and times, as messages name it. */
export function describeSlot(weekday: number, startMinute: number, endMinute: number) {
  const day = WEEKDAYS.find((entry) => entry.value === weekday)?.short ?? "";
  return `${day} ${formatMinute(startMinute)}–${formatMinute(endMinute)}`;
}

/** Whether two time ranges overlap; touching ends do not. */
export function overlaps(a: { start: number; end: number }, b: { start: number; end: number }) {
  return a.start < b.end && b.start < a.end;
}

/**
 * A short, stable key for a set of lessons, so a confirmation ("this removes
 * 12 lessons") is honoured only for the lessons that were shown.
 */
export function lessonsKey(ids: string[]) {
  let hash = 5381;

  for (const id of [...ids].sort()) {
    for (let index = 0; index < id.length; index += 1) {
      hash = ((hash << 5) + hash + id.charCodeAt(index)) | 0;
    }
    hash = ((hash << 5) + hash + 44) | 0;
  }

  return `${ids.length}-${(hash >>> 0).toString(36)}`;
}

/** Lessons placed per subject, for "Mathematics 5 of 6". */
export function placedBySubject(lessons: { subjectId: string }[]) {
  const counts = new Map<string, number>();

  for (const lesson of lessons) {
    counts.set(lesson.subjectId, (counts.get(lesson.subjectId) ?? 0) + 1);
  }

  return counts;
}

// ---------------------------------------------------------------------------
// Stage 3 (2026-12-06): the week as a grid, leave and hours
// ---------------------------------------------------------------------------

export type GridCell =
  | { kind: "period"; number: number; start: number; end: number }
  | { kind: "break"; name: string; start: number; end: number };

export type GridRow = {
  /** 2n for period n, 2k + 1 for a break after period k: the rows' order. */
  key: number;
  kind: "period" | "break";
  /** "Period 3", or the break's name on the first day that has it. */
  label: string;
  /** "08:20–09:10": the times most of the days with this row have it (the first on a tie). */
  time: string;
  start: number;
  end: number;
  /** One per teaching day, in order; null where that day has no such period or break. */
  cells: (GridCell | null)[];
};

/**
 * A schedule's week as a table, for the downloads: a row per period and per
 * break, a column per teaching day. A day that runs differently fills only the
 * rows it has. Each row is labelled with the times most days have it; a cell
 * on a day whose times differ carries its own, so the grid stays short enough
 * to print on one page.
 */
export function weekGrid(plan: SchedulePlan): { days: number[]; rows: GridRow[] } {
  const days = [...plan.teachingDays].sort((a, b) => a - b);
  const byKey = new Map<number, (GridCell | null)[]>();

  days.forEach((weekday, column) => {
    let lastPeriod = 0;

    for (const slot of slotsOf(plan.periodMinutes, dayFor(plan, weekday))) {
      const key = slot.kind === "period" ? 2 * slot.number : 2 * lastPeriod + 1;
      if (slot.kind === "period") lastPeriod = slot.number;

      const cells = byKey.get(key) ?? days.map(() => null);
      cells[column] =
        slot.kind === "period"
          ? { kind: "period", number: slot.number, start: slot.start, end: slot.end }
          : { kind: "break", name: slot.name, start: slot.start, end: slot.end };
      byKey.set(key, cells);
    }
  });

  const rows = [...byKey.entries()]
    .sort(([a], [b]) => a - b)
    .map(([key, cells]): GridRow => {
      const present = cells.filter((cell): cell is GridCell => cell !== null);
      const first = present[0];
      const sameAs = (cell: GridCell) =>
        present.filter((other) => other.start === cell.start && other.end === cell.end).length;
      const usual = present.reduce((best, cell) => (sameAs(cell) > sameAs(best) ? cell : best), first);

      return {
        key,
        kind: first.kind,
        label: first.kind === "period" ? `Period ${first.number}` : first.name,
        time: `${formatMinute(usual.start)}–${formatMinute(usual.end)}`,
        start: usual.start,
        end: usual.end,
        cells,
      };
    });

  return { days, rows };
}

/** Kigali is UTC+2 all year round. */
const KIGALI_OFFSET_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Today's date in Kigali as a UTC-midnight date, the way leave dates are
 * stored (`toUtcDate`), so the two compare directly.
 */
export function kigaliToday(now: Date = new Date()) {
  const local = new Date(now.getTime() + KIGALI_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
}

export function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * DAY_MS);
}

/** A UTC-midnight date's ISO weekday: Monday 1 … Sunday 7. */
export function isoWeekday(date: Date) {
  return date.getUTCDay() === 0 ? 7 : date.getUTCDay();
}

/**
 * How many of a teacher's weekly lessons fall on the dates from `from` to `to`
 * (both included, UTC-midnight dates): each date counts the lessons on its
 * weekday. School holidays are not known here, so they count too.
 */
export function lessonsBetween(lessons: { weekday: number }[], from: Date, to: Date) {
  const perWeekday = new Map<number, number>();
  for (const lesson of lessons) {
    perWeekday.set(lesson.weekday, (perWeekday.get(lesson.weekday) ?? 0) + 1);
  }

  let count = 0;
  for (let date = from; date.getTime() <= to.getTime(); date = addDays(date, 1)) {
    count += perWeekday.get(isoWeekday(date)) ?? 0;
  }

  return count;
}

/** The later of two dates. */
export function laterOf(a: Date, b: Date) {
  return a.getTime() >= b.getTime() ? a : b;
}

/** The earlier of two dates. */
export function earlierOf(a: Date, b: Date) {
  return a.getTime() <= b.getTime() ? a : b;
}

/** "15 h", "12 h 30 min", "40 min": a week's teaching time. */
export function formatHours(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** A week's teaching time, from the lessons' own times. */
export function weeklyMinutes(lessons: { startMinute: number; endMinute: number }[]) {
  return lessons.reduce((sum, lesson) => sum + lesson.endMinute - lesson.startMinute, 0);
}
