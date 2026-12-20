import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { subjectResult, type SheetTest } from "../../lib/marks.ts";
import {
  marksheetParts,
  marksheetValue,
  marksOnly,
  shortTermName,
  splitIntoBands,
  yearParts,
  type Marksheet,
  type MarksheetSubjectInput,
} from "../../lib/marksheet.ts";

const ge = (over: Partial<MarksheetSubjectInput> = {}): MarksheetSubjectInput => ({
  maxMarks: 100,
  catPercent: 50,
  scheme: "CAT_EXAM",
  kind: null,
  kinds: ["CAT", "EXAM"],
  ...over,
});

const tvet = (over: Partial<MarksheetSubjectInput> = {}): MarksheetSubjectInput => ({
  maxMarks: 50,
  catPercent: 50,
  scheme: "TVET",
  kind: "SPECIFIC",
  kinds: [],
  ...over,
});

describe("marksheetParts", () => {
  test("a CAT/exam subject: CAT, Exam and Total, each out of its share", () => {
    assert.deepEqual(
      marksheetParts(ge({ maxMarks: 60, catPercent: 40 })).map((part) => [part.key, part.label, part.outOf]),
      [
        ["CAT", "CAT", 24],
        ["EXAM", "Exam", 36],
        ["TOTAL", "Total", 60],
      ],
    );
  });

  test("a share of 0 is left out", () => {
    assert.deepEqual(marksheetParts(ge({ catPercent: 0 })).map((part) => part.key), ["EXAM", "TOTAL"]);
    assert.deepEqual(marksheetParts(ge({ catPercent: 100 })).map((part) => part.key), ["CAT", "TOTAL"]);
  });

  test("an odd share is rounded to one decimal", () => {
    assert.equal(marksheetParts(ge({ maxMarks: 25, catPercent: 33 }))[0].outOf, 8.3);
  });

  test("a TVET module: the kinds its sheet has, in RTB's order, then the mark", () => {
    assert.deepEqual(
      marksheetParts(tvet({ kinds: ["COMPREHENSIVE", "FORMATIVE"] })).map((part) => [part.key, part.label, part.outOf]),
      [
        ["FORMATIVE", "FA", 50],
        ["COMPREHENSIVE", "CA", 50],
        ["TOTAL", "Mark", 50],
      ],
    );
  });

  test("a TVET module with no tests yet: the kinds it takes", () => {
    assert.deepEqual(marksheetParts(tvet({ kind: "SPECIFIC" })).map((part) => part.key), [
      "FORMATIVE",
      "INTEGRATED",
      "COMPREHENSIVE",
      "TOTAL",
    ]);
    assert.deepEqual(marksheetParts(tvet({ kind: "GENERAL" })).map((part) => part.key), [
      "FORMATIVE",
      "COMPREHENSIVE",
      "TOTAL",
    ]);
  });
});

describe("marksheetValue", () => {
  const tests: SheetTest[] = [
    { id: "c1", kind: "CAT", maxScore: 20 },
    { id: "c2", kind: "CAT", maxScore: 30 },
    { id: "ex", kind: "EXAM", maxScore: 50 },
  ];

  test("reads the parts subjectResult works out", () => {
    const result = subjectResult(
      { maxMarks: 100, catPercent: 50 },
      tests,
      new Map([
        ["c1", 10],
        ["c2", 20],
        ["ex", 40],
      ]),
    );
    assert.equal(marksheetValue(result, "CAT"), 30);
    assert.equal(marksheetValue(result, "EXAM"), 40);
    assert.equal(marksheetValue(result, "TOTAL"), 70);
  });

  test("a part not complete yet is null, and so is the total", () => {
    const result = subjectResult({ maxMarks: 100, catPercent: 50 }, tests, new Map([["ex", 40]]));
    assert.equal(marksheetValue(result, "CAT"), null);
    assert.equal(marksheetValue(result, "EXAM"), 40);
    assert.equal(marksheetValue(result, "TOTAL"), null);
  });

  test("a TVET part, and none on a subject with no sheet", () => {
    const result = subjectResult(
      { maxMarks: 50, catPercent: 50, scheme: "TVET" },
      [
        { id: "f", kind: "FORMATIVE", maxScore: 20 },
        { id: "c", kind: "COMPREHENSIVE", maxScore: 100 },
      ],
      new Map([
        ["f", 10],
        ["c", 80],
      ]),
    );
    assert.equal(marksheetValue(result, "FORMATIVE"), 25);
    assert.equal(marksheetValue(result, "COMPREHENSIVE"), 40);
    assert.equal(marksheetValue(result, "INTEGRATED"), null);
    assert.equal(marksheetValue(result, "TOTAL"), 33);
    assert.equal(marksheetValue(null, "TOTAL"), null);
  });
});

describe("the year's columns", () => {
  test("shortTermName", () => {
    assert.equal(shortTermName("Term 1"), "T1");
    assert.equal(shortTermName(" Term 3 "), "T3");
    assert.equal(shortTermName("Holiday term"), "Holiday term");
  });

  test("one column per term, then the year, then any extra", () => {
    const parts = yearParts(
      [
        { id: "a", name: "Term 1", outOf: 60 },
        { id: "b", name: "Term 2", outOf: null },
      ],
      { label: "Annual", title: "Annual average", outOf: 60 },
      [{ key: "DECISION", label: "C/NYC", title: "Decision", outOf: null }],
    );
    assert.deepEqual(
      parts.map((part) => [part.key, part.label, part.outOf]),
      [
        ["term:a", "T1", 60],
        ["term:b", "T2", null],
        ["YEAR", "Annual", 60],
        ["DECISION", "C/NYC", null],
      ],
    );
    assert.equal(parts[0].title, "Term 1");
  });
});

describe("splitIntoBands", () => {
  test("everything that fits is one band", () => {
    assert.deepEqual(splitIntoBands([100, 100, 100], 300), [[0, 1, 2]]);
    assert.deepEqual(splitIntoBands([], 300), []);
  });

  test("as few bands as fit, as even as that allows", () => {
    // Greedy filling would give [0..3] and [4]; evened out it is 3 and 2.
    assert.deepEqual(splitIntoBands([100, 100, 100, 100, 100], 400), [
      [0, 1, 2],
      [3, 4],
    ]);
  });

  test("subjects stay whole and in order, and a wide one gets a band of its own", () => {
    const bands = splitIntoBands([80, 500, 80, 80], 300);
    assert.deepEqual(bands.flat(), [0, 1, 2, 3]);
    assert.ok(bands.some((band) => band.length === 1 && band[0] === 1));
  });

  test("never more bands than greedy filling needs", () => {
    const widths = [72, 75, 75, 90, 68, 72, 75, 75, 90, 68, 72, 75, 75, 90, 68, 72, 75, 75, 90, 68];
    const bands = splitIntoBands(widths, 700);
    const sums = bands.map((band) => band.reduce((sum, index) => sum + widths[index], 0));
    assert.equal(bands.length, 3);
    assert.ok(sums.every((value) => value <= 700));
    assert.ok(Math.max(...sums) - Math.min(...sums) <= 100);
  });
});

describe("marksOnly", () => {
  const sheet: Marksheet = {
    notes: { marksOnly: "Marks.", detailed: "Parts." },
    students: 1,
    subjects: 2,
    totalOutOf: 200,
    groups: [
      {
        id: "math",
        label: "MATH",
        title: "Mathematics",
        code: "MATH",
        turned: false,
        columns: [
          { key: "CAT", label: "CAT", title: "CATs", outOf: 40 },
          { key: "EXAM", label: "Exam", title: "Exam", outOf: 60 },
          { key: "TOTAL", label: "Total", title: "Total", outOf: 100, emphasis: true },
        ],
      },
      {
        id: "m1",
        label: "SWDPR301",
        title: "Module",
        code: "SWDPR301",
        turned: false,
        columns: [
          { key: "term:t1", label: "T1", title: "Term 1", outOf: 100 },
          { key: "YEAR", label: "Annual", title: "Annual", outOf: 100, emphasis: true },
          { key: "DECISION", label: "C/NYC", title: "Decision", outOf: null },
        ],
      },
    ],
    rows: [
      {
        id: "s1",
        name: "Ana",
        studentNumber: "001",
        position: 1,
        total: 150,
        percentage: 75,
        cells: { "math:CAT": 30, "math:EXAM": 45, "math:TOTAL": 75, "m1:YEAR": 75, "m1:DECISION": "C" },
      },
    ],
  };

  test("keeps only each subject's mark (total, year, decision)", () => {
    const shown = marksOnly(sheet);
    assert.deepEqual(
      shown.groups.map((group) => group.columns.map((column) => column.key)),
      [["TOTAL"], ["YEAR", "DECISION"]],
    );
  });

  test("leaves rows, totals and the original sheet alone", () => {
    const shown = marksOnly(sheet);
    assert.equal(shown.rows, sheet.rows);
    assert.equal(shown.totalOutOf, 200);
    assert.equal(sheet.groups[0].columns.length, 3);
  });
});
