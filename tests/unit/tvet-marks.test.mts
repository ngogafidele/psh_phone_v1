import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  DEFAULT_PASS_LINES,
  moduleDecision,
  moduleTerm,
  needsReassessment,
  nextTestTitle,
  hasNoMarks,
  parsePercent,
  passLineFor,
  roundWhole,
  sheetGap,
  shownAnnualPercent,
  subjectResult,
  tvetModuleYear,
  tvetKindsFor,
  tvetSheetGap,
  tvetTermResult,
  tvetYearResult,
  type SheetTest,
} from "../../lib/marks.ts";

import { SAMPLE, sheetOf, type Row } from "./tvet-sample.mts";

function termResultOf(row: Row, term: number) {
  const { tests, scores } = sheetOf(row, term);
  const assessed = tests.length > 0;
  return {
    assessed,
    result: assessed ? subjectResult({ maxMarks: row.weight, catPercent: 50, scheme: "TVET" }, tests, scores) : null,
  };
}

function termOf(term: number) {
  return tvetTermResult(
    SAMPLE.map((row) => {
      const { assessed, result } = termResultOf(row, term);
      return { weight: row.weight, assessed, total: result?.total ?? null };
    }),
  );
}

describe("TVET term results, as the sample report", () => {
  test("term marks are the average of the kinds given, half up", () => {
    const mark = (code: string, term: number) =>
      termResultOf(SAMPLE.find((row) => row.code === code)!, term).result?.total;
    assert.equal(mark("CCMCI301", 0), 12);
    assert.equal(mark("CCMBC302", 0), 12); // (7 + 16) / 2 = 11.5
    assert.equal(mark("CSAPA301", 1), 37); // (48 + 25) / 2 = 36.5
    assert.equal(mark("CSAPA301", 2), 55); // (39 + 78 + 48) / 3
    assert.equal(mark("CSACD301", 2), 35); // 35.33
  });

  test("term 1: 527 of 920, 57.28%", () => {
    assert.deepEqual(termOf(0), { total: 527, possible: 920, percentage: 57.28, incomplete: 0 });
  });

  test("term 2: 480 of 930, 51.61%", () => {
    assert.deepEqual(termOf(1), { total: 480, possible: 930, percentage: 51.61, incomplete: 0 });
  });

  test("term 3: 725 of 1130, 64.16%", () => {
    assert.deepEqual(termOf(2), { total: 725, possible: 1130, percentage: 64.16, incomplete: 0 });
  });

  test("a module with no tests that term is left out, not incomplete", () => {
    assert.equal(termResultOf(SAMPLE.find((row) => row.code === "CSAIA301")!, 0).assessed, false);
  });

  test("a missing mark in an assessed module makes the term incomplete", () => {
    const result = tvetTermResult([
      { weight: 30, assessed: true, total: 20 },
      { weight: 50, assessed: true, total: null },
      { weight: 60, assessed: false, total: null },
    ]);
    assert.deepEqual(result, { total: null, possible: 80, percentage: null, incomplete: 1 });
  });
});

describe("TVET year, as the sample report", () => {
  const years = SAMPLE.map((row) => ({
    row,
    year: tvetModuleYear(
      row.weight,
      [0, 1, 2].map((term) => {
        const { assessed, result } = termResultOf(row, term);
        return moduleTerm(assessed, result);
      }),
    ),
  }));

  test("every module's annual average matches the sample, but English", () => {
    for (const { row, year } of years) {
      if (row.code === "CCMEN301") continue;
      assert.equal(year.average, row.annual, row.code);
    }
  });

  test("English comes out at 23, not the sample's 24, which its marks do not give", () => {
    // Formative (20 + 26 + 26) / 3 = 24, Comprehensive (24 + 20 + 24) / 3 = 22.67.
    assert.equal(years.find(({ row }) => row.code === "CCMEN301")!.year.average, 23);
  });

  test("the year: 740 of 1190 (the sample's 741 counts English as 24)", () => {
    const result = tvetYearResult(years.map(({ row, year }) => ({ weight: row.weight, year })));
    assert.deepEqual(result, { total: 740, possible: 1190, percentage: 62.18, incomplete: 0 });
  });

  test("with the sample's own annual averages, the year is 62.27%", () => {
    const printed = SAMPLE.map((row) => ({
      weight: row.weight,
      year: { assessedTerms: 1, average: row.annual, percent: (row.annual / row.weight) * 100, provisional: false },
    }));
    assert.equal(tvetYearResult(printed).percentage, 62.27);
  });

  test("each module's decision matches the sample, with the default pass lines", () => {
    for (const { row, year } of years) {
      const line = passLineFor(row.kind, DEFAULT_PASS_LINES);
      // Re-assessments are entered only below the line.
      const re = needsReassessment(year.percent, line) ? row.re : null;
      assert.equal(moduleDecision(year.percent, re, line), row.decision, row.code);
    }
  });

  test("an assessed term with a missing mark makes the year provisional", () => {
    const year = tvetModuleYear(30, [
      { assessed: true, complete: true, parts: { FORMATIVE: 20, COMPREHENSIVE: 24 } },
      { assessed: true, complete: false, parts: { FORMATIVE: 10 } },
      { assessed: false, complete: false, parts: {} },
    ]);
    assert.equal(year.provisional, true);
    assert.equal(year.average, 22);
    assert.equal(year.assessedTerms, 2);
  });
});

describe("TVET sheets", () => {
  test("any assessment is enough for a mark; only an empty sheet has a gap", () => {
    assert.equal(tvetSheetGap([]), "No assessment yet");
    assert.equal(tvetSheetGap([{ id: "a", kind: "FORMATIVE", maxScore: 30 }]), null);
    assert.equal(tvetSheetGap([{ id: "b", kind: "COMPREHENSIVE", maxScore: 30 }]), null);
    assert.equal(
      tvetSheetGap([
        { id: "a", kind: "FORMATIVE", maxScore: 30 },
        { id: "b", kind: "COMPREHENSIVE", maxScore: 30 },
      ]),
      null,
    );
    assert.equal(sheetGap({ maxMarks: 30, catPercent: 50, scheme: "TVET" }, []), "No assessment yet");
  });

  test("a sheet with only formative, or only comprehensive, averages what it has", () => {
    const weights = { maxMarks: 60, catPercent: 50, scheme: "TVET" as const };
    const formativeOnly = subjectResult(
      weights,
      [
        { id: "f1", kind: "FORMATIVE", maxScore: 20 },
        { id: "f2", kind: "FORMATIVE", maxScore: 30 },
      ],
      new Map([
        ["f1", 10],
        ["f2", 15],
      ]),
    );
    // Formative 25/50 x 60 = 30, the only kind given.
    assert.equal(formativeOnly.total, 30);
    assert.deepEqual(formativeOnly.tvet, { FORMATIVE: 30, INTEGRATED: null, COMPREHENSIVE: null });

    const comprehensiveOnly = subjectResult(weights, [{ id: "c", kind: "COMPREHENSIVE", maxScore: 100 }], new Map([["c", 80]]));
    assert.equal(comprehensiveOnly.total, 48);
    assert.deepEqual(comprehensiveOnly.tvet, { FORMATIVE: null, INTEGRATED: null, COMPREHENSIVE: 48 });
  });

  test("several tests of a kind are added together and scaled to the weight", () => {
    const tests: SheetTest[] = [
      { id: "f1", kind: "FORMATIVE", maxScore: 20 },
      { id: "f2", kind: "FORMATIVE", maxScore: 30 },
      { id: "c", kind: "COMPREHENSIVE", maxScore: 100 },
    ];
    const result = subjectResult(
      { maxMarks: 60, catPercent: 50, scheme: "TVET" },
      tests,
      new Map([
        ["f1", 10],
        ["f2", 15],
        ["c", 80],
      ]),
    );
    // Formative 25/50 x 60 = 30, Comprehensive 80/100 x 60 = 48: (30 + 48) / 2 = 39.
    assert.equal(result.total, 39);
    assert.deepEqual(result.tvet, { FORMATIVE: 30, INTEGRATED: null, COMPREHENSIVE: 48 });
  });

  test("a formative the learner missed is left out of their formative part", () => {
    const tests: SheetTest[] = [
      { id: "f1", kind: "FORMATIVE", maxScore: 20 },
      { id: "f2", kind: "FORMATIVE", maxScore: 30 },
      { id: "f3", kind: "FORMATIVE", maxScore: 50 },
      { id: "c", kind: "COMPREHENSIVE", maxScore: 100 },
    ];
    const result = subjectResult(
      { maxMarks: 60, catPercent: 50, scheme: "TVET" },
      tests,
      new Map([
        ["f1", 10],
        ["f2", 15],
        ["c", 80],
      ]),
    );
    // f3 not sat: Formative 25/50 x 60 = 30, as if f3 did not exist; (30 + 48) / 2 = 39.
    assert.equal(result.total, 39);
    assert.equal(result.missing, 0);
    assert.deepEqual(result.tvet, { FORMATIVE: 30, INTEGRATED: null, COMPREHENSIVE: 48 });
  });

  test("no formative sat: the mark is the comprehensive part alone", () => {
    const tests: SheetTest[] = [
      { id: "f1", kind: "FORMATIVE", maxScore: 20 },
      { id: "f2", kind: "FORMATIVE", maxScore: 30 },
      { id: "c", kind: "COMPREHENSIVE", maxScore: 100 },
    ];
    const result = subjectResult({ maxMarks: 60, catPercent: 50, scheme: "TVET" }, tests, new Map([["c", 80]]));
    assert.equal(result.total, 48);
    assert.equal(result.missing, 0);
    assert.deepEqual(result.tvet, { FORMATIVE: null, INTEGRATED: null, COMPREHENSIVE: 48 });
  });

  test("no comprehensive sat: the mark is the formative part alone", () => {
    const tests: SheetTest[] = [
      { id: "f1", kind: "FORMATIVE", maxScore: 20 },
      { id: "f2", kind: "FORMATIVE", maxScore: 30 },
      { id: "c1", kind: "COMPREHENSIVE", maxScore: 100 },
      { id: "c2", kind: "COMPREHENSIVE", maxScore: 50 },
    ];
    const weights = { maxMarks: 60, catPercent: 50, scheme: "TVET" as const };
    const none = subjectResult(weights, tests, new Map([["f1", 10], ["f2", 15]]));
    // Formative 25/50 x 60 = 30, the only part the learner has.
    assert.equal(none.total, 30);
    assert.equal(none.missing, 0);

    // One of two comprehensives sat: only that one counts. c1 80/100 x 60 = 48; (30 + 48) / 2 = 39.
    const one = subjectResult(weights, tests, new Map([["f1", 10], ["f2", 15], ["c1", 80]]));
    assert.equal(one.total, 39);
    assert.deepEqual(one.tvet, { FORMATIVE: 30, INTEGRATED: null, COMPREHENSIVE: 48 });
  });

  test("a missed integrated is left out: formative and comprehensive are averaged", () => {
    const tests: SheetTest[] = [
      { id: "f1", kind: "FORMATIVE", maxScore: 20 },
      { id: "f2", kind: "FORMATIVE", maxScore: 30 },
      { id: "i", kind: "INTEGRATED", maxScore: 50 },
      { id: "c", kind: "COMPREHENSIVE", maxScore: 100 },
    ];
    const result = subjectResult(
      { maxMarks: 60, catPercent: 50, scheme: "TVET" },
      tests,
      new Map([
        ["f1", 10],
        ["c", 80],
      ]),
    );
    // Learner B: Formative 10/20 x 60 = 30, Comprehensive 80/100 x 60 = 48; (30 + 48) / 2 = 39 of 60.
    assert.equal(result.total, 39);
    assert.equal(result.missing, 0);
    assert.deepEqual(result.tvet, { FORMATIVE: 30, INTEGRATED: null, COMPREHENSIVE: 48 });
  });

  test("a module the learner has no mark in is left out; their other modules count", () => {
    const weights = { maxMarks: 60, catPercent: 50, scheme: "TVET" as const };
    const tests: SheetTest[] = [
      { id: "f", kind: "FORMATIVE", maxScore: 20 },
      { id: "i", kind: "INTEGRATED", maxScore: 50 },
      { id: "c", kind: "COMPREHENSIVE", maxScore: 100 },
    ];
    const none = subjectResult(weights, tests, new Map());
    // One mark is enough for a module mark: the formative part alone, 30.
    const some = subjectResult(weights, tests, new Map([["f", 10]]));
    assert.equal(some.total, 30);
    const full = subjectResult(weights, tests, new Map([["f", 10], ["i", 25], ["c", 80]]));
    assert.equal(hasNoMarks(none), true);
    assert.equal(hasNoMarks(some), false);
    assert.equal(hasNoMarks(full), false);
    // A CAT/exam result carries no count, so it is never taken for "no marks".
    assert.equal(hasNoMarks(subjectResult({ maxMarks: 100, catPercent: 50 }, [{ id: "x", kind: "CAT", maxScore: 20 }], new Map())), false);
    assert.equal(hasNoMarks(null), false);

    // As getClassResults builds a learner's term: the module with no marks drops out.
    const term = tvetTermResult(
      [
        { weight: 60, result: full },
        { weight: 40, result: none },
      ].map(({ weight, result }) => ({ weight, assessed: !hasNoMarks(result), total: result.total })),
    );
    // Full: (30 + 30 + 48) / 3 = 36 of 60.
    assert.deepEqual(term, { total: 36, possible: 60, percentage: 60, incomplete: 0 });

    // A module with some marks counts with the mark from them: (36 + 30) of (60 + 60) = 55%.
    const both = tvetTermResult([
      { weight: 60, assessed: !hasNoMarks(full), total: full.total },
      { weight: 60, assessed: !hasNoMarks(some), total: some.total },
    ]);
    assert.deepEqual(both, { total: 66, possible: 120, percentage: 55, incomplete: 0 });
  });

  test("CAT and exam sheets compute exactly as before", () => {
    const result = subjectResult(
      { maxMarks: 100, catPercent: 50 },
      [
        { id: "c", kind: "CAT", maxScore: 20 },
        { id: "e", kind: "EXAM", maxScore: 50 },
      ],
      new Map([
        ["c", 15],
        ["e", 40],
      ]),
    );
    assert.deepEqual(result, { cat: 37.5, exam: 40, total: 77.5, missing: 0 });
  });

  test("default titles per kind", () => {
    assert.equal(nextTestTitle("FORMATIVE", []), "Formative assessment 1");
    assert.equal(nextTestTitle("COMPREHENSIVE", ["Comprehensive assessment 1"]), "Comprehensive assessment 2");
    assert.equal(nextTestTitle("CAT", ["CAT 1"]), "CAT 2");
  });
});

describe("pass lines and decisions", () => {
  test("defaults: 50% complementary and general, 70% specific; no kind takes general", () => {
    assert.equal(passLineFor("COMPLEMENTARY", DEFAULT_PASS_LINES), 50);
    assert.equal(passLineFor("GENERAL", DEFAULT_PASS_LINES), 50);
    assert.equal(passLineFor("SPECIFIC", DEFAULT_PASS_LINES), 70);
    assert.equal(passLineFor(null, { complementary: 40, general: 55, specific: 75 }), 55);
  });

  test("reaching the line is C; the re-assessment decides below it", () => {
    assert.equal(moduleDecision(70, null, 70), "C");
    assert.equal(moduleDecision(69.9, null, 70), "NYC");
    assert.equal(moduleDecision(48, 60, 70), "NYC");
    assert.equal(moduleDecision(48, 70, 70), "C");
    assert.equal(moduleDecision(null, null, 70), null);
  });

  test("a re-assessment is a whole percentage", () => {
    assert.deepEqual(parsePercent(""), { ok: true, percent: null });
    assert.deepEqual(parsePercent(" 53 "), { ok: true, percent: 53 });
    assert.equal(parsePercent("101").ok, false);
    assert.equal(parsePercent("5.5").ok, false);
  });

  test("half up", () => {
    assert.equal(roundWhole(11.5), 12);
    assert.equal(roundWhole(11.49), 11);
  });
});

describe("which assessments a module takes (2026-12-10)", () => {
  test("integrated assessment is for specific modules only", () => {
    assert.deepEqual(tvetKindsFor("SPECIFIC"), ["FORMATIVE", "INTEGRATED", "COMPREHENSIVE"]);
    assert.deepEqual(tvetKindsFor("COMPLEMENTARY"), ["FORMATIVE", "COMPREHENSIVE"]);
    assert.deepEqual(tvetKindsFor("GENERAL"), ["FORMATIVE", "COMPREHENSIVE"]);
  });

  test("a module with no kind yet is treated as general", () => {
    assert.deepEqual(tvetKindsFor(null), ["FORMATIVE", "COMPREHENSIVE"]);
  });
});

describe("a module's annual % as shown", () => {
  test("one decimal, so a figure just under the line is not shown as the line", () => {
    // 139 of 200 is 69.5%: below a 70% line, so NYC, and shown as 69.5, not 70.
    const year = tvetModuleYear(200, [{ assessed: true, complete: true, parts: { FORMATIVE: 139, COMPREHENSIVE: 139 } }]);
    assert.equal(year.average, 139);
    assert.equal(shownAnnualPercent(year.percent!), 69.5);
    assert.equal(moduleDecision(year.percent, null, 70), "NYC");
  });

  test("a half rounds up, from the exact figure", () => {
    assert.equal(shownAnnualPercent(64.55), 64.6);
    assert.equal(shownAnnualPercent((71 / 110) * 100), 64.5);
    assert.equal(shownAnnualPercent(100), 100);
  });
});
