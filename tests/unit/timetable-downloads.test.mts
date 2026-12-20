import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { defaultSchedule, type SchedulePlan } from "../../lib/bell-schedule.ts";
import { classTimetableSheet, teacherTimetableSheet, uniqueSheetNames } from "../../lib/excel/timetable.ts";
import { addTableSheet, createWorkbook } from "../../lib/excel/workbook.ts";
import {
  formatHours,
  isoWeekday,
  kigaliToday,
  lessonsBetween,
  weekGrid,
  weeklyMinutes,
} from "../../lib/timetable.ts";

// The default day: 07:30, 50-minute periods, a 20-minute "Morning break" after
// period 2 and a 60-minute "Lunch" after period 5, ending at 15:30.
function plan(overrides: Partial<SchedulePlan> = {}): SchedulePlan {
  return { ...defaultSchedule(), ...overrides };
}

const shortFriday = plan({ changedDays: [{ weekday: 5, day: { startMinute: 450, periods: 4, breaks: [] } }] });

describe("weekGrid", () => {
  test("a row per period and break, in the day's order", () => {
    const { days, rows } = weekGrid(plan());

    assert.deepEqual(days, [1, 2, 3, 4, 5]);
    assert.deepEqual(
      rows.map((row) => row.label),
      ["Period 1", "Period 2", "Morning break", "Period 3", "Period 4", "Period 5", "Lunch", "Period 6", "Period 7", "Period 8"],
    );
    assert.equal(rows[0].time, "07:30–08:20");
    assert.equal(rows[2].time, "09:10–09:30");
    assert.ok(rows.every((row) => row.cells.every((cell) => cell !== null)));
  });

  test("a day that runs differently fills only its own rows", () => {
    const { rows } = weekGrid(shortFriday);
    const friday = (label: string) => rows.find((row) => row.label === label)!.cells[4];

    assert.equal(friday("Morning break"), null);
    assert.equal(friday("Period 5"), null);
    assert.deepEqual(friday("Period 3"), { kind: "period", number: 3, start: 550, end: 600 });
  });

  test("a row takes the times most days have it", () => {
    const { rows } = weekGrid(shortFriday);
    const time = (label: string) => rows.find((row) => row.label === label)!.time;

    assert.equal(time("Period 2"), "08:20–09:10");
    assert.equal(time("Period 3"), "09:30–10:20");
    assert.equal(time("Period 6"), "13:00–13:50");

    // A tie goes to the first day: Monday's 07:30 over Tuesday's 08:00.
    const twoStarts = plan({
      teachingDays: [1, 2],
      changedDays: [{ weekday: 2, day: { startMinute: 480, periods: 8, breaks: [] } }],
    });
    assert.equal(weekGrid(twoStarts).rows[0].time, "07:30–08:20");
  });

  test("Saturday is a column when it is a teaching day", () => {
    assert.deepEqual(weekGrid(plan({ teachingDays: [6, 1, 2] })).days, [1, 2, 6]);
  });
});

describe("dates, leave and hours", () => {
  test("today is Kigali's date, as a UTC-midnight date", () => {
    // 23:30 UTC on Sunday 6 December is 01:30 on Monday 7 December in Kigali.
    assert.equal(kigaliToday(new Date("2026-12-06T23:30:00Z")).toISOString(), "2026-12-07T00:00:00.000Z");
    assert.equal(kigaliToday(new Date("2026-12-06T21:59:00Z")).toISOString(), "2026-12-06T00:00:00.000Z");
  });

  test("weekdays are ISO: Monday 1, Sunday 7", () => {
    assert.equal(isoWeekday(new Date("2026-12-07T00:00:00Z")), 1);
    assert.equal(isoWeekday(new Date("2026-12-06T00:00:00Z")), 7);
    assert.equal(isoWeekday(new Date("2026-12-12T00:00:00Z")), 6);
  });

  test("lessons missed count each date's weekday, both ends included", () => {
    const lessons = [{ weekday: 1 }, { weekday: 1 }, { weekday: 3 }, { weekday: 6 }];
    const monday = new Date("2026-12-07T00:00:00Z");

    assert.equal(lessonsBetween(lessons, monday, new Date("2026-12-13T00:00:00Z")), 4);
    assert.equal(lessonsBetween(lessons, monday, new Date("2026-12-20T00:00:00Z")), 8);
    assert.equal(lessonsBetween(lessons, monday, monday), 2);
    assert.equal(lessonsBetween(lessons, new Date("2026-12-08T00:00:00Z"), monday), 0);
  });

  test("a week's teaching time", () => {
    assert.equal(weeklyMinutes([{ startMinute: 450, endMinute: 500 }, { startMinute: 500, endMinute: 540 }]), 90);
    assert.equal(formatHours(90), "1 h 30 min");
    assert.equal(formatHours(900), "15 h");
    assert.equal(formatHours(40), "40 min");
  });
});

describe("the download tables", () => {
  const lessons = [
    { weekday: 1, period: 1, subject: { name: "Mathematics" }, teacher: { name: "Jeanne Uwase" } },
    { weekday: 5, period: 3, subject: { name: "English" }, teacher: null },
  ];
  const sheet = classTimetableSheet({
    className: "S1 A",
    level: "Senior 1",
    academicYearName: "2026-2027",
    plan: shortFriday,
    lessons,
    generated: "6 Dec 2026, 14:05",
  });
  const cell = (label: string, column: number) => {
    const index = sheet.rows.findIndex((row) => row.label === label);
    return String(sheet.columns[column].value(sheet.rows[index], index) ?? "");
  };

  test("a class's grid: a column per day after the period", () => {
    assert.deepEqual(sheet.columns.map((column) => column.header), ["Period", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
    assert.equal(sheet.title, "S1 A timetable");
    assert.deepEqual(sheet.meta, [
      "S1 A · Senior 1 · 2026-2027 · 50-minute periods, Mon–Fri · generated 6 Dec 2026, 14:05",
    ]);
  });

  test("each cell: the lesson, Free, the break, or nothing", () => {
    assert.equal(cell("Period 1", 0), "Period 1\n07:30–08:20");
    assert.equal(cell("Period 1", 1), "Mathematics\nJeanne Uwase");
    assert.equal(cell("Period 1", 2), "Free");
    assert.equal(cell("Morning break", 1), "Morning break");
    assert.equal(cell("Morning break", 5), "");
  });

  test("only a day whose times differ from the label carries its own", () => {
    assert.equal(cell("Period 3", 0), "Period 3\n09:30–10:20");
    assert.equal(cell("Period 3", 5), "English\n09:10–10:00");
    assert.equal(cell("Period 3", 1), "Free");
  });

  test("a teacher's list: by day, then time", () => {
    const teacher = teacherTimetableSheet({
      teacherName: "Jeanne Uwase",
      position: "Teacher",
      academicYearName: "2026-2027",
      generated: null,
      lessons: [
        { weekday: 2, period: 1, startMinute: 450, endMinute: 500, className: "S2 B", subjectName: "Mathematics" },
        { weekday: 1, period: 3, startMinute: 570, endMinute: 620, className: "S1 A", subjectName: "Mathematics" },
        { weekday: 1, period: 1, startMinute: 450, endMinute: 490, className: "P5", subjectName: "Mathematics" },
      ],
    });

    assert.deepEqual(teacher.rows.map((row) => row.className), ["P5", "S1 A", "S2 B"]);
    assert.equal(teacher.meta?.[0], "Jeanne Uwase · Teacher · 2026-2027");
    assert.ok(teacher.meta?.includes("3 lessons a week, 2 h 20 min of teaching"));
    assert.equal(teacher.columns[1].value(teacher.rows[0], 0), "07:30–08:10");
  });

  test("tab names stay unique and legal", () => {
    assert.deepEqual(uniqueSheetNames(["S1 A", "s1 a", "P1/2", "S1 A"]), ["S1 A", "s1 a (2)", "P1 2", "S1 A (3)"]);
    assert.equal(uniqueSheetNames(["x".repeat(40)])[0].length, 26);
    // Excel reserves "History"; ExcelJS throws on it.
    const [history] = uniqueSheetNames(["History"]);
    assert.equal(history, "History (1)");
    assert.doesNotThrow(() => createWorkbook("School").addWorksheet(history));
  });

  test("the grid builds as a workbook, its cells wrapped", () => {
    const workbook = createWorkbook("Test School");
    const worksheet = addTableSheet(workbook, sheet);
    // Title, one line of details, a blank row, then the header.
    const header = worksheet.getRow(4);

    assert.equal(header.getCell(2).value, "Monday");
    assert.equal(worksheet.getRow(5).getCell(2).value, "Mathematics\nJeanne Uwase");
    assert.equal(worksheet.getRow(5).getCell(2).alignment?.wrapText, true);
    assert.notEqual(worksheet.getRow(1).getCell(1).alignment?.wrapText, true);
  });
});
