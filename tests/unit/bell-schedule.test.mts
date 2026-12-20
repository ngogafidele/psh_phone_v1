import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  dayEnd,
  dayFor,
  defaultSchedule,
  formatMinute,
  parseMinute,
  planProblems,
  scheduleSectionFromKey,
  scheduleSections,
  slotsOf,
  weekdayRange,
  weekPatterns,
  type SchedulePlan,
} from "../../lib/bell-schedule.ts";
import { SchoolCategory, SchoolSection, SchoolType } from "../../lib/generated/prisma/enums.ts";
import { bellScheduleSchema, problemsByPath } from "../../lib/schemas/timetable.ts";

const day = { startMinute: 7 * 60 + 30, periods: 4, breaks: [{ name: "Break", afterPeriod: 2, minutes: 20 }] };

function plan(overrides: Partial<SchedulePlan> = {}): SchedulePlan {
  return { ...defaultSchedule(), ...overrides };
}

describe("slotsOf and dayEnd", () => {
  test("periods follow each other, a break falls after its period", () => {
    const slots = slotsOf(40, day);

    assert.deepEqual(
      slots.map((slot) => `${slot.kind === "period" ? `P${slot.number}` : slot.name} ${formatMinute(slot.start)}-${formatMinute(slot.end)}`),
      ["P1 07:30-08:10", "P2 08:10-08:50", "Break 08:50-09:10", "P3 09:10-09:50", "P4 09:50-10:30"],
    );
    assert.equal(dayEnd(40, day), 10 * 60 + 30);
  });

  test("the default day ends at 15:30", () => {
    const { periodMinutes, usual } = defaultSchedule();
    assert.equal(formatMinute(dayEnd(periodMinutes, usual)), "15:30");
  });

  test("a break after the last period is neither shown nor counted", () => {
    const late = { ...day, breaks: [{ name: "After", afterPeriod: 4, minutes: 30 }] };

    assert.equal(slotsOf(40, late).filter((slot) => slot.kind === "break").length, 0);
    assert.equal(dayEnd(40, late), 7 * 60 + 30 + 160);
  });

  test("dayEnd agrees with the last slot", () => {
    const slots = slotsOf(50, defaultSchedule().usual);
    assert.equal(slots.at(-1)!.end, dayEnd(50, defaultSchedule().usual));
  });
});

describe("times", () => {
  test("formats 24-hour, wrapping past midnight", () => {
    assert.equal(formatMinute(450), "07:30");
    assert.equal(formatMinute(0), "00:00");
    assert.equal(formatMinute(1440 + 70), "01:10");
  });

  test("parses only real 24-hour times", () => {
    assert.equal(parseMinute("07:30"), 450);
    assert.equal(parseMinute("7:05"), 425);
    assert.equal(parseMinute("24:00"), null);
    assert.equal(parseMinute("07:60"), null);
    assert.equal(parseMinute(""), null);
    assert.equal(parseMinute("7.30"), null);
  });

  test("weekday ranges join runs of three or more", () => {
    assert.equal(weekdayRange([1, 2, 3, 4, 5]), "Mon–Fri");
    assert.equal(weekdayRange([5, 1, 3]), "Mon, Wed, Fri");
    assert.equal(weekdayRange([1, 2, 4, 5, 6]), "Mon, Tue, Thu–Sat");
  });
});

describe("sections", () => {
  test("one schedule per section, youngest first", () => {
    const sections = scheduleSections({
      category: SchoolCategory.GENERAL_EDUCATION,
      type: SchoolType.PRIMARY_AND_SECONDARY,
      hasNursery: true,
    });

    assert.deepEqual(sections.map((entry) => entry.key), ["nursery", "primary", "secondary"]);
    assert.equal(sections[0].section, SchoolSection.NURSERY);
  });

  test("a TVET school has one, with no section", () => {
    const tvet = { category: SchoolCategory.TVET, type: null, hasNursery: false };

    assert.deepEqual(scheduleSections(tvet), [{ key: "school", section: null, label: "All levels" }]);
    assert.equal(scheduleSectionFromKey("primary", tvet), null);
  });

  test("a section the school does not run is not found", () => {
    const primary = { category: SchoolCategory.GENERAL_EDUCATION, type: SchoolType.PRIMARY, hasNursery: false };

    assert.equal(scheduleSectionFromKey("secondary", primary), null);
    assert.equal(scheduleSectionFromKey("primary", primary)?.section, SchoolSection.PRIMARY);
  });
});

describe("days that run differently", () => {
  const friday = { startMinute: 7 * 60 + 30, periods: 5, breaks: [] };
  const week = plan({ changedDays: [{ weekday: 5, day: friday }] });

  test("a changed day follows its own plan, the others the usual", () => {
    assert.equal(dayFor(week, 5), friday);
    assert.equal(dayFor(week, 1), week.usual);
  });

  test("the week groups the usual days, then each different day", () => {
    const patterns = weekPatterns(week);

    assert.deepEqual(patterns.map((pattern) => pattern.weekdays), [[1, 2, 3, 4], [5]]);
    assert.equal(patterns[0].usual, true);
    assert.equal(patterns[1].usual, false);
  });

  test("a changed day the same as the usual one is shown with it", () => {
    const same = plan({ changedDays: [{ weekday: 2, day: structuredClone(defaultSchedule().usual) }] });
    assert.deepEqual(weekPatterns(same).map((pattern) => pattern.weekdays), [[1, 2, 3, 4, 5]]);
  });

  test("two changed days alike are shown together", () => {
    const alike = plan({
      changedDays: [
        { weekday: 3, day: friday },
        { weekday: 5, day: structuredClone(friday) },
      ],
    });
    assert.deepEqual(weekPatterns(alike).map((pattern) => pattern.weekdays), [[1, 2, 4], [3, 5]]);
  });
});

describe("planProblems", () => {
  test("the default has none", () => {
    assert.deepEqual(planProblems(defaultSchedule()), []);
  });

  test("a break must fall between two periods", () => {
    const problems = planProblems(
      plan({ usual: { ...day, breaks: [{ name: "Late", afterPeriod: 4, minutes: 10 }] } }),
    );
    assert.deepEqual(problems.map((problem) => problem.path.join(".")), ["usual.breaks.0.afterPeriod"]);
  });

  test("two breaks after the same period are refused", () => {
    const problems = planProblems(
      plan({
        usual: {
          ...day,
          breaks: [
            { name: "A", afterPeriod: 2, minutes: 10 },
            { name: "B", afterPeriod: 2, minutes: 10 },
          ],
        },
      }),
    );
    assert.deepEqual(problems.map((problem) => problem.path.join(".")), ["usual.breaks.1.afterPeriod"]);
  });

  test("a day must start by 05:00 and end by 20:00", () => {
    assert.deepEqual(
      planProblems(plan({ usual: { ...day, startMinute: 4 * 60 } })).map((p) => p.path.join(".")),
      ["usual.startMinute"],
    );
    const late = planProblems(plan({ periodMinutes: 60, usual: { startMinute: 12 * 60, periods: 9, breaks: [] } }));
    assert.deepEqual(late.map((p) => p.path.join(".")), ["usual.end"]);
    assert.match(late[0].message, /21:00/);
  });

  test("ending exactly at 20:00 is fine", () => {
    assert.deepEqual(planProblems(plan({ periodMinutes: 60, usual: { startMinute: 12 * 60, periods: 8, breaks: [] } })), []);
  });

  test("only a teaching day, once, can run differently", () => {
    const problems = planProblems(
      plan({
        teachingDays: [1, 2, 3, 4, 5],
        changedDays: [
          { weekday: 6, day },
          { weekday: 5, day },
          { weekday: 5, day },
        ],
      }),
    );
    assert.deepEqual(
      problems.map((p) => p.path.join(".")),
      ["changedDays.0.weekday", "changedDays.2.weekday"],
    );
  });

  test("a changed day's own problems name it", () => {
    const problems = planProblems(
      plan({ changedDays: [{ weekday: 5, day: { ...day, startMinute: 60 } }] }),
    );
    assert.deepEqual(problems.map((p) => p.path.join(".")), ["changedDays.0.day.startMinute"]);
  });
});

describe("bellScheduleSchema", () => {
  test("accepts the default", () => {
    assert.equal(bellScheduleSchema.safeParse(defaultSchedule()).success, true);
  });

  test("names a blank or out-of-range number by its path", () => {
    const parsed = bellScheduleSchema.safeParse(
      plan({ periodMinutes: Number.NaN, usual: { ...day, periods: 15 } }),
    );
    assert.equal(parsed.success, false);
    const problems = problemsByPath(parsed.error!);
    assert.ok(problems.periodMinutes);
    assert.ok(problems["usual.periods"]);
  });

  test("period length from 15 to 120", () => {
    assert.equal(bellScheduleSchema.safeParse(plan({ periodMinutes: 14 })).success, false);
    assert.equal(bellScheduleSchema.safeParse(plan({ periodMinutes: 15 })).success, true);
    assert.equal(bellScheduleSchema.safeParse(plan({ periodMinutes: 121 })).success, false);
  });

  test("needs a teaching day, and Sunday is not one", () => {
    assert.equal(bellScheduleSchema.safeParse(plan({ teachingDays: [] })).success, false);
    assert.equal(bellScheduleSchema.safeParse(plan({ teachingDays: [0] })).success, false);
    assert.equal(bellScheduleSchema.safeParse(plan({ teachingDays: [7] })).success, false);
  });

  test("a break needs a name and 5 to 180 minutes", () => {
    const parsed = bellScheduleSchema.safeParse(
      plan({ usual: { ...day, breaks: [{ name: "  ", afterPeriod: 1, minutes: 4 }] } }),
    );
    const problems = problemsByPath(parsed.error!);
    assert.ok(problems["usual.breaks.0.name"]);
    assert.ok(problems["usual.breaks.0.minutes"]);
  });

  test("runs the cross-field rules once the numbers are valid", () => {
    const parsed = bellScheduleSchema.safeParse(
      plan({ usual: { ...day, breaks: [{ name: "Late", afterPeriod: 4, minutes: 10 }] } }),
    );
    assert.ok(problemsByPath(parsed.error!)["usual.breaks.0.afterPeriod"]);
  });

  test("trims a break's name", () => {
    const parsed = bellScheduleSchema.safeParse(
      plan({ usual: { ...day, breaks: [{ name: "  Lunch ", afterPeriod: 2, minutes: 30 }] } }),
    );
    assert.equal(parsed.data?.usual.breaks[0].name, "Lunch");
  });
});
