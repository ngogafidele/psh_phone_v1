import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  nextTestTitle,
  parseScore,
  positions,
  roundMark,
  sheetGap,
  sheetShares,
  subjectResult,
  termResult,
  testsSummary,
  type SheetTest,
} from "../../lib/marks.ts";
import {
  createAssessmentSchema,
  saveMarksSchema,
  updateAssessmentSchema,
} from "../../lib/schemas/marks.ts";

const fiftyFifty = { maxMarks: 100, catPercent: 50 };
const cat1: SheetTest = { id: "c1", kind: "CAT", maxScore: 20 };
const cat2: SheetTest = { id: "c2", kind: "CAT", maxScore: 30 };
const exam: SheetTest = { id: "e", kind: "EXAM", maxScore: 80 };
const scores = (entries: Record<string, number>) => new Map(Object.entries(entries));

describe("sheetShares", () => {
  test("splits the subject's maximum by the CAT share", () => {
    assert.deepEqual(sheetShares(fiftyFifty), { cat: 50, exam: 50 });
    assert.deepEqual(sheetShares({ maxMarks: 40, catPercent: 50 }), { cat: 20, exam: 20 });
    assert.deepEqual(sheetShares({ maxMarks: 100, catPercent: 40 }), { cat: 40, exam: 60 });
  });
});

describe("subjectResult", () => {
  test("adds the CATs up and scales each part to its share", () => {
    // CATs 15/20 + 24/30 = 39/50 -> 39 of 50; exam 60/80 -> 37.5 of 50.
    const result = subjectResult(fiftyFifty, [cat1, cat2, exam], scores({ c1: 15, c2: 24, e: 60 }));
    assert.deepEqual(result, { cat: 39, exam: 37.5, total: 76.5, missing: 0 });
  });

  test("a test's own maximum does not change its weight inside the CATs", () => {
    // 10/10 and 0/90 is 10/100 of the CAT share, not half of it.
    const result = subjectResult(
      fiftyFifty,
      [{ id: "a", kind: "CAT", maxScore: 10 }, { id: "b", kind: "CAT", maxScore: 90 }, exam],
      scores({ a: 10, b: 0, e: 80 }),
    );
    assert.equal(result.cat, 5);
    assert.equal(result.total, 55);
  });

  test("a missing mark leaves the total out and counts what is missing", () => {
    const result = subjectResult(fiftyFifty, [cat1, cat2, exam], scores({ c1: 15, e: 60 }));
    assert.equal(result.cat, null);
    assert.equal(result.exam, 37.5);
    assert.equal(result.total, null);
    assert.equal(result.missing, 1);
  });

  test("with no CAT on the sheet there is no total, however the exam went", () => {
    const result = subjectResult(fiftyFifty, [exam], scores({ e: 80 }));
    assert.equal(result.cat, null);
    assert.equal(result.total, null);
    assert.equal(result.missing, 0);
  });

  test("a part with no share needs no test", () => {
    const allExam = subjectResult({ maxMarks: 100, catPercent: 0 }, [exam], scores({ e: 40 }));
    assert.deepEqual(allExam, { cat: 0, exam: 50, total: 50, missing: 0 });
  });

  test("results are rounded to one decimal", () => {
    const thirds = subjectResult(
      fiftyFifty,
      [{ id: "a", kind: "CAT", maxScore: 3 }, { id: "x", kind: "EXAM", maxScore: 3 }],
      scores({ a: 1, x: 1 }),
    );
    assert.equal(thirds.cat, 16.7);
    assert.equal(thirds.total, 33.3);
  });
});

describe("sheetGap", () => {
  test("names what a sheet still needs before anyone has a total", () => {
    assert.equal(sheetGap(fiftyFifty, []), "No CAT or exam yet");
    assert.equal(sheetGap(fiftyFifty, [exam]), "No CAT yet");
    assert.equal(sheetGap(fiftyFifty, [cat1]), "No exam yet");
    assert.equal(sheetGap(fiftyFifty, [cat1, exam]), null);
    assert.equal(sheetGap({ maxMarks: 100, catPercent: 0 }, [exam]), null);
  });
});

describe("termResult", () => {
  test("adds the subjects up, out of their maximums", () => {
    assert.deepEqual(
      termResult([
        { maxMarks: 100, total: 76.5 },
        { maxMarks: 40, total: 30 },
      ]),
      { total: 106.5, possible: 140, percentage: 76.1, incomplete: 0 },
    );
  });

  test("one incomplete subject leaves the term incomplete", () => {
    const result = termResult([
      { maxMarks: 100, total: 76.5 },
      { maxMarks: 40, total: null },
    ]);
    assert.equal(result.total, null);
    assert.equal(result.percentage, null);
    assert.equal(result.incomplete, 1);
    assert.equal(result.possible, 140);
  });

  test("no subjects is no result", () => {
    assert.equal(termResult([]).percentage, null);
  });
});

describe("positions", () => {
  test("highest first; ties share a place and the next one skips", () => {
    const placed = positions([
      { key: "a", percentage: 70 },
      { key: "b", percentage: 90 },
      { key: "c", percentage: 70 },
      { key: "d", percentage: 60 },
    ]);
    assert.deepEqual([...placed.entries()].sort(), [["a", 2], ["b", 1], ["c", 2], ["d", 4]]);
  });

  test("a student without a complete term is not placed", () => {
    const placed = positions([
      { key: "a", percentage: null },
      { key: "b", percentage: 50 },
    ]);
    assert.equal(placed.has("a"), false);
    assert.equal(placed.get("b"), 1);
  });
});

describe("parseScore", () => {
  test("blank is not entered", () => {
    assert.deepEqual(parseScore("  ", 20), { ok: true, score: null });
  });

  test("a whole number up to the maximum", () => {
    assert.deepEqual(parseScore(" 0 ", 20), { ok: true, score: 0 });
    assert.deepEqual(parseScore("20", 20), { ok: true, score: 20 });
    assert.deepEqual(parseScore("21", 20), { ok: false, error: "At most 20" });
  });

  test("anything else is refused", () => {
    for (const text of ["12.5", "-1", "ten", "1e2"]) {
      assert.deepEqual(parseScore(text, 100), { ok: false, error: "A whole number" }, text);
    }
  });
});

describe("nextTestTitle", () => {
  test("the next free CAT number, and the exam", () => {
    assert.equal(nextTestTitle("CAT", []), "CAT 1");
    assert.equal(nextTestTitle("CAT", ["CAT 1", "cat 2", "Quiz"]), "CAT 3");
    assert.equal(nextTestTitle("CAT", ["CAT 2"]), "CAT 1");
    assert.equal(nextTestTitle("EXAM", ["CAT 1"]), "Exam");
  });
});

describe("roundMark", () => {
  test("one decimal place", () => {
    assert.equal(roundMark(12.345), 12.3);
    assert.equal(roundMark(12.35), 12.4);
  });
});

describe("assessment schemas", () => {
  const form = { classId: "c", subjectId: "s", termId: "t", kind: "CAT", maxScore: "20" };
  const errorsFor = (input: unknown, field: string) => {
    const result = createAssessmentSchema.safeParse(input);
    return result.success ? [] : ((result.error.flatten().fieldErrors as Record<string, string[]>)[field] ?? []);
  };

  test("a blank name is left for the action to fill in", () => {
    assert.equal(createAssessmentSchema.parse({ ...form, title: "  " }).title, undefined);
    assert.equal(createAssessmentSchema.parse({ ...form, title: " Quiz   1 " }).title, "Quiz 1");
  });

  test("what a test is out of is a whole number from 1 to 1000", () => {
    assert.equal(createAssessmentSchema.parse(form).maxScore, 20);
    assert.deepEqual(errorsFor({ ...form, maxScore: "" }, "maxScore"), ["Enter what the test is out of."]);
    assert.deepEqual(errorsFor({ ...form, maxScore: "0" }, "maxScore"), ["A test must be out of at least 1."]);
    assert.deepEqual(errorsFor({ ...form, maxScore: "1001" }, "maxScore"), ["Keep it to 1000 or less."]);
    assert.deepEqual(errorsFor({ ...form, maxScore: "7.5" }, "maxScore"), ["Use a whole number, e.g. 20."]);
  });

  test("only a CAT or the exam", () => {
    assert.ok(!createAssessmentSchema.safeParse({ ...form, kind: "QUIZ" }).success);
  });

  test("an edit needs a name", () => {
    assert.ok(!updateAssessmentSchema.safeParse({ assessmentId: "a", title: " ", maxScore: "10" }).success);
  });

  test("saving needs at least one cell", () => {
    assert.ok(!saveMarksSchema.safeParse({ sheetId: "s", entries: [] }).success);
    assert.ok(saveMarksSchema.safeParse({ sheetId: "s", entries: [{ assessmentId: "a", studentId: "x", score: "" }] }).success);
  });
});

describe("testsSummary", () => {
  test("nothing for a sheet with no tests", () => {
    assert.equal(testsSummary([]), null);
  });

  test("CATs counted, the exam named", () => {
    assert.equal(testsSummary(["CAT"]), "1 CAT");
    assert.equal(testsSummary(["CAT", "EXAM", "CAT"]), "2 CATs · Exam");
    assert.equal(testsSummary(["EXAM"]), "Exam");
  });

  test("a TVET sheet's kinds, in RTB's order", () => {
    assert.equal(
      testsSummary(["COMPREHENSIVE", "FORMATIVE", "FORMATIVE", "INTEGRATED"]),
      "2 Formative assessments · 1 Integrated assessment · 1 Comprehensive assessment",
    );
    assert.equal(testsSummary(["FORMATIVE"]), "1 Formative assessment");
  });
});
