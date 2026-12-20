import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { defaultSchedule, type SchedulePlan } from "../../lib/bell-schedule.ts";
import { SchoolCategory, SchoolSection, SchoolType } from "../../lib/generated/prisma/enums.ts";
import { lessonSchema } from "../../lib/schemas/timetable.ts";
import {
  describeSlot,
  findClash,
  lessonsKey,
  levelsOfSection,
  overlaps,
  periodTime,
  placedBySubject,
  retime,
  scheduleSectionForLevel,
} from "../../lib/timetable.ts";

// The default day: 07:30, 50-minute periods, a 20-minute break after period 2
// and a 60-minute lunch after period 5, ending at 15:30.
function plan(overrides: Partial<SchedulePlan> = {}): SchedulePlan {
  return { ...defaultSchedule(), ...overrides };
}

const allSections = {
  category: SchoolCategory.GENERAL_EDUCATION,
  type: SchoolType.PRIMARY_AND_SECONDARY,
  hasNursery: true,
};
const tvet = { category: SchoolCategory.TVET, type: null, hasNursery: false };

describe("scheduleSectionForLevel and levelsOfSection", () => {
  test("a level follows its own section's schedule", () => {
    assert.equal(scheduleSectionForLevel("Nursery 2", allSections)?.key, "nursery");
    assert.equal(scheduleSectionForLevel("Primary 6", allSections)?.key, "primary");
    assert.equal(scheduleSectionForLevel("Senior 1", allSections)?.key, "secondary");
  });

  test("a TVET school's one schedule covers every level", () => {
    assert.equal(scheduleSectionForLevel("Level 4", tvet)?.key, "school");
    assert.equal(levelsOfSection(null), null);
  });

  test("a level the school no longer teaches has no schedule", () => {
    const primary = { category: SchoolCategory.GENERAL_EDUCATION, type: SchoolType.PRIMARY, hasNursery: false };

    assert.equal(scheduleSectionForLevel("Senior 2", primary), null);
    assert.equal(scheduleSectionForLevel("Nursery 1", primary), null);
    assert.equal(scheduleSectionForLevel("Primary 3", primary)?.key, "primary");
  });

  test("a section's levels", () => {
    assert.deepEqual(levelsOfSection(SchoolSection.NURSERY), ["Nursery 1", "Nursery 2", "Nursery 3"]);
    assert.equal(levelsOfSection(SchoolSection.SECONDARY)?.length, 6);
  });
});

describe("periodTime", () => {
  test("periods count the breaks before them", () => {
    assert.deepEqual(periodTime(plan(), 1, 1), { start: 450, end: 500 });
    assert.deepEqual(periodTime(plan(), 1, 2), { start: 500, end: 550 });
    assert.deepEqual(periodTime(plan(), 1, 3), { start: 570, end: 620 });
    assert.deepEqual(periodTime(plan(), 1, 6), { start: 780, end: 830 });
    assert.deepEqual(periodTime(plan(), 1, 8), { start: 880, end: 930 });
  });

  test("no time for a period or day that does not exist", () => {
    assert.equal(periodTime(plan(), 1, 9), null);
    assert.equal(periodTime(plan(), 1, 0), null);
    assert.equal(periodTime(plan(), 1, 1.5), null);
    assert.equal(periodTime(plan(), 6, 1), null);
  });

  test("a day that runs differently has its own times", () => {
    const friday = { startMinute: 480, periods: 4, breaks: [] };
    const changed = plan({ changedDays: [{ weekday: 5, day: friday }] });

    assert.deepEqual(periodTime(changed, 5, 2), { start: 530, end: 580 });
    assert.equal(periodTime(changed, 5, 5), null);
    assert.deepEqual(periodTime(changed, 4, 5), { start: 670, end: 720 });
  });
});

describe("retime", () => {
  const lesson = (id: string, weekday: number, period: number, startMinute: number, endMinute: number) => ({
    id,
    weekday,
    period,
    startMinute,
    endMinute,
  });

  test("lessons keep their period and take its new times", () => {
    const lessons = [lesson("a", 1, 1, 450, 500), lesson("b", 1, 3, 570, 620)];
    const { kept, removed } = retime(lessons, plan({ periodMinutes: 40 }));

    assert.deepEqual(removed, []);
    assert.deepEqual(
      kept.map((entry) => [entry.id, entry.newStart, entry.newEnd, entry.moved]),
      [
        ["a", 450, 490, true],
        ["b", 550, 590, true],
      ],
    );
  });

  test("an unchanged lesson is not marked moved", () => {
    const { kept } = retime([lesson("a", 2, 2, 500, 550)], plan());
    assert.equal(kept[0].moved, false);
  });

  test("lessons on a dropped day or period are removed", () => {
    const lessons = [lesson("a", 5, 1, 450, 500), lesson("b", 1, 8, 880, 930), lesson("c", 1, 7, 830, 880)];
    const shorter = plan({ teachingDays: [1, 2, 3, 4], usual: { ...defaultSchedule().usual, periods: 7 } });
    const { kept, removed } = retime(lessons, shorter);

    assert.deepEqual(removed.map((entry) => entry.id), ["a", "b"]);
    assert.deepEqual(kept.map((entry) => entry.id), ["c"]);
  });
});

describe("findClash and overlaps", () => {
  const booking = (id: string, staffMemberId: string, weekday: number, startMinute: number, endMinute: number) => ({
    id,
    staffMemberId,
    weekday,
    startMinute,
    endMinute,
  });

  test("the same teacher at overlapping times clashes", () => {
    const clash = findClash([booking("a", "t1", 1, 450, 500), booking("b", "t1", 1, 480, 520)]);
    assert.deepEqual(clash?.map((entry) => entry.id), ["a", "b"]);
  });

  test("a long lesson clashes with one inside it", () => {
    const clash = findClash([
      booking("a", "t1", 1, 450, 600),
      booking("b", "t1", 1, 620, 660),
      booking("c", "t1", 1, 500, 540),
    ]);
    assert.deepEqual(clash?.map((entry) => entry.id), ["a", "c"]);
  });

  test("touching times, other days and other teachers do not clash", () => {
    assert.equal(
      findClash([
        booking("a", "t1", 1, 450, 500),
        booking("b", "t1", 1, 500, 550),
        booking("c", "t1", 2, 450, 500),
        booking("d", "t2", 1, 450, 500),
      ]),
      null,
    );
  });

  test("overlaps ignores touching ends", () => {
    assert.equal(overlaps({ start: 450, end: 500 }, { start: 500, end: 550 }), false);
    assert.equal(overlaps({ start: 450, end: 501 }, { start: 500, end: 550 }), true);
    assert.equal(overlaps({ start: 400, end: 600 }, { start: 500, end: 550 }), true);
  });
});

describe("describeSlot, lessonsKey and placedBySubject", () => {
  test("a slot is named by its day and times", () => {
    assert.equal(describeSlot(2, 500, 550), "Tue 08:20–09:10");
  });

  test("the key ignores order and changes with the lessons", () => {
    assert.equal(lessonsKey(["a", "b", "c"]), lessonsKey(["c", "a", "b"]));
    assert.notEqual(lessonsKey(["a", "b"]), lessonsKey(["a", "c"]));
    assert.notEqual(lessonsKey(["ab"]), lessonsKey(["a", "b"]));
    assert.match(lessonsKey(["a", "b"]), /^2-/);
  });

  test("lessons are counted per subject", () => {
    const counts = placedBySubject([{ subjectId: "m" }, { subjectId: "e" }, { subjectId: "m" }]);
    assert.equal(counts.get("m"), 2);
    assert.equal(counts.get("e"), 1);
    assert.equal(counts.get("k"), undefined);
  });
});

describe("lessonSchema", () => {
  const valid = { weekday: 1, period: 3, subjectId: "subject", staffMemberId: "", version: null };

  test("a blank teacher means none", () => {
    const parsed = lessonSchema.safeParse(valid);
    assert.equal(parsed.success, true);
    assert.equal(parsed.data?.staffMemberId, null);
  });

  test("a weekday or period out of range is refused", () => {
    assert.equal(lessonSchema.safeParse({ ...valid, weekday: 7 }).success, false);
    assert.equal(lessonSchema.safeParse({ ...valid, period: 0 }).success, false);
    assert.equal(lessonSchema.safeParse({ ...valid, subjectId: "" }).success, false);
  });
});
