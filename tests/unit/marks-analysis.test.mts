import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  bandIndex,
  bandTone,
  classAnalysis,
  figure,
  GENERAL_PASS_LINE,
  median,
  sheetAnalysis,
  sheetPassLine,
  spreadBars,
} from "../../lib/marks-analysis.ts";
import { DEFAULT_PASS_LINES } from "../../lib/marks.ts";

const cat = { id: "c", kind: "CAT" as const, title: "CAT 1", maxScore: 20 };
const exam = { id: "e", kind: "EXAM" as const, title: "Exam", maxScore: 50 };
const weights = { maxMarks: 100, catPercent: 50 };

describe("figure and median", () => {
  test("one decimal at most", () => {
    assert.equal(figure(76.5), "76.5");
    assert.equal(figure(76), "76");
    assert.equal(figure(66.666), "66.7");
  });

  test("median of odd and even counts", () => {
    assert.equal(median([3, 1, 2]), 2);
    assert.equal(median([4, 1, 3, 2]), 2.5);
  });
});

describe("bands", () => {
  test("ten bands, 100 in the last", () => {
    assert.equal(bandIndex(0), 0);
    assert.equal(bandIndex(49.9), 4);
    assert.equal(bandIndex(50), 5);
    assert.equal(bandIndex(100), 9);
  });

  test("a band is below, above, or holds the line", () => {
    assert.equal(bandTone({ from: 40, to: 50 }, 50), "below");
    assert.equal(bandTone({ from: 50, to: 60 }, 50), "above");
    assert.equal(bandTone({ from: 60, to: 70 }, 65), "mixed");
  });

  test("counts each percentage once", () => {
    const bars = spreadBars([12, 55, 58, 100], 50);
    assert.equal(bars.length, 10);
    assert.deepEqual(
      bars.map((bar) => bar.value),
      [0, 1, 0, 0, 0, 2, 0, 0, 0, 1],
    );
    assert.equal(bars[5].detail, "2 students");
    assert.equal(bars[1].detail, "1 student");
  });
});

describe("sheetPassLine", () => {
  test("50% for General Education, the module's line at TVET", () => {
    assert.equal(sheetPassLine("CAT_EXAM", null, null), GENERAL_PASS_LINE);
    assert.equal(sheetPassLine(undefined, null, null), 50);
    assert.equal(sheetPassLine("TVET", "SPECIFIC", null), DEFAULT_PASS_LINES.specific);
    assert.equal(sheetPassLine("TVET", "GENERAL", { complementary: 50, general: 60, specific: 70 }), 60);
  });
});

describe("sheetAnalysis", () => {
  // a: CAT 20/20, exam 50/50 -> 100. b: 10/20, 20/50 -> 25 + 20 = 45.
  // c: CAT 16/20 only, exam missing -> incomplete.
  const analysis = sheetAnalysis({
    weights,
    tests: [cat, exam],
    studentIds: ["a", "b", "c"],
    scores: { "c:a": 20, "e:a": 50, "c:b": 10, "e:b": 20, "c:c": 16, "c:outsider": 2 },
    passLine: 50,
  });
  const stat = (label: string) => analysis.stats.find((item) => item.label === label)!;

  test("figures count complete results only", () => {
    assert.equal(stat("Average").value, "72.5 / 100");
    assert.equal(stat("Average").hint, "72.5%");
    assert.equal(stat("Highest").value, "100 / 100");
    assert.equal(stat("Lowest").value, "45 / 100");
    assert.equal(stat("Median").value, "72.5 / 100");
    assert.equal(stat("50% or more").value, "1 of 2");
    assert.equal(stat("Marks missing").value, "1");
    assert.equal(stat("Marks missing").hint, "2 of 3 students fully marked");
    assert.match(analysis.note!, /^1 student without a complete mark is left out/);
  });

  test("the spread holds the complete totals", () => {
    const spread = analysis.charts.find((chart) => chart.id === "spread")!;
    assert.equal(spread.scale, "count");
    assert.equal(spread.bars[4].value, 1);
    assert.equal(spread.bars[9].value, 1);
    assert.equal(spread.bars[4].tone, "below");
  });

  test("each test's average takes everyone marked in it, roster only", () => {
    const tests = analysis.charts.find((chart) => chart.id === "tests")!;
    assert.equal(tests.line, 50);
    // CAT: (20 + 10 + 16) / 3 = 15.33 of 20 -> 76.7%; the outsider's 2 is ignored.
    assert.equal(tests.bars[0].value, 76.7);
    assert.equal(tests.bars[0].tone, "above");
    assert.match(tests.bars[0].detail, /3 of 3 marked/);
    // Exam: (50 + 20) / 2 = 35 of 50 -> 70%.
    assert.equal(tests.bars[1].value, 70);
  });

  test("a sheet with no complete marks shows dashes and no note on an empty roster", () => {
    const empty = sheetAnalysis({ weights, tests: [cat, exam], studentIds: ["a"], scores: {}, passLine: 50 });
    assert.equal(empty.stats[0].value, "—");
    assert.equal(empty.charts[1].bars[0].tone, "plain");
    assert.equal(empty.charts[1].bars[0].detail, "No marks yet");

    const none = sheetAnalysis({ weights, tests: [cat], studentIds: [], scores: {}, passLine: 50 });
    assert.equal(none.note, null);
  });

  test("a TVET sheet speaks of assessments and the pass line", () => {
    const tvet = sheetAnalysis({
      weights: { maxMarks: 40, catPercent: 50, scheme: "TVET" },
      tests: [
        { id: "f", kind: "FORMATIVE", title: "Formative 1", maxScore: 10 },
        { id: "k", kind: "COMPREHENSIVE", title: "Comprehensive", maxScore: 10 },
      ],
      studentIds: ["a"],
      scores: { "f:a": 8, "k:a": 6 },
      passLine: 70,
    });
    // (32 + 24) / 2 = 28 of 40 -> 70%: on the line counts as reaching it.
    assert.equal(tvet.stats[0].value, "28 / 40");
    assert.equal(tvet.stats[4].label, "At or above the pass line");
    assert.equal(tvet.stats[4].value, "1 of 1");
    assert.equal(tvet.charts[1].title, "Average per assessment");
  });
});

describe("classAnalysis", () => {
  const analysis = classAnalysis({
    subjectWord: "subject",
    subjects: [
      { name: "Mathematics", passLine: 50, percents: [80, 40, 60] },
      { name: "Physics", passLine: 50, percents: [30, 40] },
      { name: "Art", passLine: 50, percents: [] },
    ],
    percentages: [72, 45.5, null, 61],
    terms: [
      { name: "Term 1", percentages: [50, 70, null] },
      { name: "Term 2", percentages: [null, null] },
    ],
    period: "term",
  });
  const stat = (label: string) => analysis.stats.find((item) => item.label === label)!;
  const chart = (id: string) => analysis.charts.find((item) => item.id === id)!;

  test("overall figures count placed students only", () => {
    assert.equal(stat("Highest").value, "72%");
    assert.equal(stat("Lowest").value, "45.5%");
    assert.equal(stat("Median").value, "61%");
    assert.equal(stat("50% or more").value, "2 of 3");
    assert.match(analysis.note!, /^1 student without complete results is left out/);
  });

  test("each subject's average, toned against its line, in rows", () => {
    const subjects = chart("subjects");
    assert.equal(subjects.layout, "rows");
    assert.equal(subjects.line, 50);
    assert.deepEqual(
      subjects.bars.map((bar) => [bar.label, bar.value, bar.tone]),
      [
        ["Mathematics", 60, "above"],
        ["Physics", 35, "below"],
        ["Art", 0, "plain"],
      ],
    );
    assert.equal(subjects.bars[0].detail, "3 of 4 complete");
  });

  test("the spread and the class average by term", () => {
    assert.equal(chart("spread").bars[4].value, 1);
    assert.equal(chart("spread").bars[6].value, 1);
    assert.equal(chart("spread").bars[7].value, 1);
    const terms = chart("terms");
    assert.equal(terms.bars[0].value, 60);
    assert.equal(terms.bars[0].detail, "2 students placed");
    assert.equal(terms.bars[1].tone, "plain");
  });

  test("modules with different pass lines draw no single line", () => {
    const tvet = classAnalysis({
      subjectWord: "module",
      subjects: [
        { name: "A", passLine: 50, percents: [60] },
        { name: "B", passLine: 70, percents: [60] },
      ],
      percentages: [60],
      terms: [],
      period: "year",
    });
    const modules = tvet.charts.find((item) => item.id === "subjects")!;
    assert.equal(modules.line, null);
    assert.equal(modules.title, "Average per module");
    assert.deepEqual(modules.bars.map((bar) => bar.tone), ["above", "below"]);
    assert.match(modules.bars[1].detail, /pass line 70%/);
    assert.equal(tvet.charts.find((item) => item.id === "spread")!.title, "Spread of year percentages");
    assert.equal(tvet.charts.some((item) => item.id === "terms"), false);
  });
});
