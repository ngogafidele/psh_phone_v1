// Relative rather than the "@/" alias so this pure module can also be imported
// by the verification script and the unit tests, which run under plain node
// without the bundler's path mapping.
import { sectionsOf, type SchoolLevels } from "./academic-levels.ts";
import { SchoolSection } from "./generated/prisma/enums.ts";

/**
 * A school's bell schedule (Timetable, stage 1, 2026-12-06): when its lessons
 * and breaks fall, per section (Nursery, Primary, Secondary; one for a TVET
 * school), per academic year.
 *
 * Decided with the user: the period length is fixed per section (50 minutes
 * unless the school says otherwise); each section has a usual day — start,
 * number of periods, breaks — and any teaching day may run differently. The
 * DOS, administrators and System Monitors edit it.
 *
 * Times are minutes from midnight, Kigali wall-clock, so no time zone can
 * shift them. Nothing below is stored that can be worked out: a day's end, and
 * every period's start and end, come from `slotsOf`.
 */

export const DEFAULT_PERIOD_MINUTES = 50;
export const PERIOD_MINUTES_MIN = 15;
export const PERIOD_MINUTES_MAX = 120;
export const PERIODS_MIN = 1;
export const PERIODS_MAX = 14;
export const BREAK_MINUTES_MIN = 5;
export const BREAK_MINUTES_MAX = 180;
export const BREAKS_MAX = 6;
export const BREAK_NAME_MAX = 40;
/** A school day starts at 05:00 at the earliest and ends by 20:00. */
export const DAY_EARLIEST = 5 * 60;
export const DAY_LATEST = 20 * 60;

/** ISO weekday numbers, Monday 1 to Saturday 6. Sunday is never a school day. */
export const WEEKDAYS = [
  { value: 1, label: "Monday", short: "Mon" },
  { value: 2, label: "Tuesday", short: "Tue" },
  { value: 3, label: "Wednesday", short: "Wed" },
  { value: 4, label: "Thursday", short: "Thu" },
  { value: 5, label: "Friday", short: "Fri" },
  { value: 6, label: "Saturday", short: "Sat" },
] as const;

export const DEFAULT_TEACHING_DAYS = [1, 2, 3, 4, 5];

export type BreakPlan = {
  name: string;
  /** The break comes after this period: 1 to one less than the day's periods. */
  afterPeriod: number;
  minutes: number;
};

export type DayPlan = {
  startMinute: number;
  periods: number;
  breaks: BreakPlan[];
};

export type SchedulePlan = {
  periodMinutes: number;
  teachingDays: number[];
  usual: DayPlan;
  /** Teaching days that run differently from the usual day. */
  changedDays: { weekday: number; day: DayPlan }[];
};

/** What a new schedule starts from when nothing better is saved. */
export function defaultSchedule(): SchedulePlan {
  return {
    periodMinutes: DEFAULT_PERIOD_MINUTES,
    teachingDays: [...DEFAULT_TEACHING_DAYS],
    usual: {
      startMinute: 7 * 60 + 30,
      periods: 8,
      breaks: [
        { name: "Morning break", afterPeriod: 2, minutes: 20 },
        { name: "Lunch", afterPeriod: 5, minutes: 60 },
      ],
    },
    changedDays: [],
  };
}

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

export type ScheduleSection = {
  /** Its place in a URL: "nursery", "primary", "secondary", or "school". */
  key: string;
  /** Null for a TVET school, which has one schedule and no sections. */
  section: SchoolSection | null;
  label: string;
};

const SECTION_KEYS: Record<SchoolSection, { key: string; label: string }> = {
  [SchoolSection.NURSERY]: { key: "nursery", label: "Nursery" },
  [SchoolSection.PRIMARY]: { key: "primary", label: "Primary" },
  [SchoolSection.SECONDARY]: { key: "secondary", label: "Secondary" },
};

/**
 * The schedules a school keeps: one per section it runs, youngest first, or a
 * single one for a TVET school. Follows the classification, so a section the
 * school no longer runs simply stops being offered (its saved rows are left
 * alone, and come back if the section does).
 */
export function scheduleSections(school: SchoolLevels): ScheduleSection[] {
  const sections = sectionsOf(school);

  if (sections.length === 0) {
    return [{ key: "school", section: null, label: "All levels" }];
  }

  return sections.map((section) => ({ section, ...SECTION_KEYS[section] }));
}

/** The section a URL segment names, if the school keeps it; null otherwise. */
export function scheduleSectionFromKey(key: string, school: SchoolLevels) {
  return scheduleSections(school).find((entry) => entry.key === key) ?? null;
}

// ---------------------------------------------------------------------------
// Working out a day
// ---------------------------------------------------------------------------

export type Slot =
  | { kind: "period"; number: number; start: number; end: number }
  | { kind: "break"; name: string; start: number; end: number };

/** Every period and break of a day, in order, with its start and end. */
export function slotsOf(periodMinutes: number, day: DayPlan): Slot[] {
  const breaksAfter = new Map(day.breaks.map((entry) => [entry.afterPeriod, entry]));
  const slots: Slot[] = [];
  let clock = day.startMinute;

  for (let number = 1; number <= day.periods; number += 1) {
    slots.push({ kind: "period", number, start: clock, end: clock + periodMinutes });
    clock += periodMinutes;

    const pause = breaksAfter.get(number);

    if (pause && number < day.periods) {
      slots.push({ kind: "break", name: pause.name, start: clock, end: clock + pause.minutes });
      clock += pause.minutes;
    }
  }

  return slots;
}

/** When the day ends: after its last period. */
export function dayEnd(periodMinutes: number, day: DayPlan) {
  const breakMinutes = day.breaks
    .filter((entry) => entry.afterPeriod >= 1 && entry.afterPeriod < day.periods)
    .reduce((sum, entry) => sum + entry.minutes, 0);

  return day.startMinute + day.periods * periodMinutes + breakMinutes;
}

/** The plan a weekday follows: its own if it runs differently, else the usual. */
export function dayFor(plan: SchedulePlan, weekday: number): DayPlan {
  return plan.changedDays.find((entry) => entry.weekday === weekday)?.day ?? plan.usual;
}

/** "07:30" — 24-hour, as the app writes every time. Wraps past midnight. */
export function formatMinute(value: number) {
  const minute = ((value % 1440) + 1440) % 1440;
  const hours = Math.floor(minute / 60);
  const minutes = minute % 60;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** "07:30" -> 450; null for anything that is not a 24-hour time. */
export function parseMinute(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());

  if (!match) {
    return null;
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  if (hours > 23 || minutes > 59) {
    return null;
  }

  return hours * 60 + minutes;
}

/** "Mon–Thu", "Mon, Wed, Fri": consecutive days joined into a run. */
export function weekdayRange(days: number[]) {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const runs: number[][] = [];

  for (const day of sorted) {
    const run = runs.at(-1);

    if (run && run.at(-1) === day - 1) {
      run.push(day);
    } else {
      runs.push([day]);
    }
  }

  const short = (day: number) => WEEKDAYS.find((entry) => entry.value === day)?.short ?? "";

  return runs
    .map((run) =>
      run.length >= 3 ? `${short(run[0])}–${short(run.at(-1)!)}` : run.map(short).join(", "),
    )
    .join(", ");
}

function sameDay(a: DayPlan, b: DayPlan) {
  const breaks = (day: DayPlan) =>
    [...day.breaks]
      .sort((x, y) => x.afterPeriod - y.afterPeriod)
      .map((entry) => `${entry.afterPeriod}:${entry.minutes}:${entry.name}`)
      .join("|");

  return a.startMinute === b.startMinute && a.periods === b.periods && breaks(a) === breaks(b);
}

/**
 * The teaching days grouped by the plan they follow, for showing a week: the
 * usual day first, then each different day. A changed day that turns out the
 * same as the usual one is shown with it.
 */
export function weekPatterns(plan: SchedulePlan) {
  const teaching = [...new Set(plan.teachingDays)].sort((a, b) => a - b);
  const usualDays = teaching.filter((weekday) => sameDay(dayFor(plan, weekday), plan.usual));
  const patterns: { weekdays: number[]; day: DayPlan; usual: boolean }[] = [];

  if (usualDays.length > 0) {
    patterns.push({ weekdays: usualDays, day: plan.usual, usual: true });
  }

  for (const weekday of teaching) {
    if (usualDays.includes(weekday)) continue;

    const day = dayFor(plan, weekday);
    const same = patterns.find((pattern) => !pattern.usual && sameDay(pattern.day, day));

    if (same) {
      same.weekdays.push(weekday);
    } else {
      patterns.push({ weekdays: [weekday], day, usual: false });
    }
  }

  return patterns;
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

export type PlanProblem = { path: (string | number)[]; message: string };

/**
 * The rules that span fields, which the schema's own bounds cannot see: a
 * break between two periods, never two after the same one, a day inside
 * 05:00–20:00, and changed days that are teaching days, once each.
 * Assumes each number is already within its own bounds.
 */
export function planProblems(plan: SchedulePlan): PlanProblem[] {
  const problems: PlanProblem[] = [];

  const checkDay = (day: DayPlan, path: (string | number)[]) => {
    const seen = new Set<number>();

    day.breaks.forEach((entry, index) => {
      if (entry.afterPeriod >= day.periods) {
        problems.push({
          path: [...path, "breaks", index, "afterPeriod"],
          message:
            day.periods === 1
              ? "A day of one period has no room for a break."
              : `A break must come between two periods: after period 1 to ${day.periods - 1}.`,
        });
      } else if (seen.has(entry.afterPeriod)) {
        problems.push({
          path: [...path, "breaks", index, "afterPeriod"],
          message: "Another break already comes after this period. Make them one break.",
        });
      }

      seen.add(entry.afterPeriod);
    });

    if (day.startMinute < DAY_EARLIEST) {
      problems.push({
        path: [...path, "startMinute"],
        message: `A school day starts at ${formatMinute(DAY_EARLIEST)} at the earliest.`,
      });
    }

    const end = dayEnd(plan.periodMinutes, day);

    if (end > DAY_LATEST) {
      problems.push({
        path: [...path, "end"],
        message: `This day would end at ${formatMinute(end % (24 * 60))}. It must end by ${formatMinute(DAY_LATEST)}: start earlier, or have fewer periods or shorter breaks.`,
      });
    }
  };

  if (new Set(plan.teachingDays).size !== plan.teachingDays.length) {
    problems.push({ path: ["teachingDays"], message: "Each day can be chosen once." });
  }

  checkDay(plan.usual, ["usual"]);

  const changed = new Set<number>();

  plan.changedDays.forEach((entry, index) => {
    if (!plan.teachingDays.includes(entry.weekday)) {
      problems.push({
        path: ["changedDays", index, "weekday"],
        message: "Only a teaching day can run differently.",
      });
    } else if (changed.has(entry.weekday)) {
      problems.push({
        path: ["changedDays", index, "weekday"],
        message: "This day is already changed once.",
      });
    }

    changed.add(entry.weekday);
    checkDay(entry.day, ["changedDays", index, "day"]);
  });

  return problems;
}
