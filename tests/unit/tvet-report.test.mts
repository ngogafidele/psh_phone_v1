import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  averageConduct,
  buildTvetReports,
  qualificationTitle,
  rtqfLevel,
  suggestedManagerComment,
  type TvetReport,
  type TvetReportModule,
} from "../../lib/tvet-report.ts";

import { sampleReportInput } from "./tvet-sample.mts";

const moduleOf = (report: TvetReport, code: string): TvetReportModule =>
  report.groups.flatMap((group) => group.modules).find((module) => module.code === code)!;

describe("the TVET learner's report, from the sample", () => {
  const [annual] = buildTvetReports(sampleReportInput({ kind: "annual", conduct: [36, 40, 38] }));

  test("modules are grouped complementary, general, specific, each by code", () => {
    assert.deepEqual(
      annual.groups.map((group) => [group.title, group.modules.length]),
      [
        ["Complementary modules", 8],
        ["General modules", 8],
        ["Specific modules", 7],
      ],
    );
    assert.deepEqual(
      annual.groups[0].modules.slice(0, 3).map((module) => module.code),
      ["CCMBC302", "CCMCI301", "CCMCL302"],
    );
  });

  test("each term shows the parts given, N/A for integrated on a complementary module, and the term mark", () => {
    const cell = moduleOf(annual, "CCMCI301").terms[0];
    assert.deepEqual(cell, { assessed: true, parts: { FORMATIVE: 8, INTEGRATED: "na", COMPREHENSIVE: 16 }, mark: 12 });
    assert.equal(moduleOf(annual, "CCMCI301").integrated, false);
    assert.deepEqual(moduleOf(annual, "CSAPA301").terms[2], {
      assessed: true,
      parts: { FORMATIVE: 39, INTEGRATED: 78, COMPREHENSIVE: 48 },
      mark: 55,
    });
  });

  test("a term the module was not assessed in is not assessed", () => {
    assert.deepEqual(moduleOf(annual, "CSAIA301").terms[0], { assessed: false });
    assert.deepEqual(moduleOf(annual, "GENFE301").terms[0], { assessed: false });
  });

  test("the year: annual average, %, re-assessment and decision", () => {
    assert.deepEqual(moduleOf(annual, "CSACI301").annual, {
      average: 48,
      percent: 60,
      reassessment: 70,
      decision: "C",
      provisional: false,
    });
    assert.equal(moduleOf(annual, "CSACM301").annual?.decision, "NYC");
    // At or above the line: no re-assessment shown, even though the sample has none.
    assert.equal(moduleOf(annual, "CSAPA301").annual?.reassessment, null);
  });

  test("per term: weights assessed, total and %", () => {
    assert.deepEqual(
      annual.termSummaries.map(({ total, possible, percentage }) => [total, possible, percentage]),
      [
        [527, 920, 57.28],
        [480, 930, 51.61],
        [725, 1130, 64.16],
      ],
    );
  });

  test("the year: 740 of 1190, 62.18%, two modules not yet competent", () => {
    assert.equal(annual.year?.total, 740);
    assert.equal(annual.year?.possible, 1190);
    assert.equal(annual.year?.percentage, 62.18);
    assert.equal(annual.year?.notYetCompetent, 2);
    assert.equal(annual.provisional, false);
  });

  test("behaviour per term, and the year's as their average", () => {
    assert.equal(annual.showConduct, true);
    assert.deepEqual(
      annual.termSummaries.map((summary) => summary.conduct),
      [36, 40, 38],
    );
    assert.equal(annual.year?.conduct, 38);
  });
});

describe("a term's report", () => {
  const [term2] = buildTvetReports(sampleReportInput({ kind: "term", terms: 2 }));

  test("shows that term and the ones before, and the year so far", () => {
    assert.equal(term2.kind, "term");
    assert.deepEqual(term2.terms.map((term) => term.name), ["Term 1", "Term 2"]);
    // CCMCI301: formative 8 and 8, comprehensive 16 and 18: (8 + 17) / 2 = 12.5 -> 13
    // after two terms (12 for the whole year).
    assert.equal(moduleOf(term2, "CCMCI301").annual?.average, 13);
    // Over the weights of the modules assessed in terms 1 and 2 only.
    assert.equal(term2.year?.possible, 1190 - 200);
  });

  test("lists only modules assessed in its terms", () => {
    // CSAIA301 is assessed in term 3 only.
    assert.equal(moduleOf(term2, "CSAIA301"), undefined);
    assert.equal(term2.groups.flatMap((group) => group.modules).length, 22);
  });

  test("prints no behaviour when the school does not use Discipline", () => {
    assert.equal(term2.showConduct, false);
    assert.deepEqual(
      term2.termSummaries.map((summary) => summary.conduct),
      [null, null],
    );
  });
});

describe("integrated assessment, as the sample prints it (2026-12-10)", () => {
  const [annual] = buildTvetReports(sampleReportInput({ kind: "annual" }));

  test("a specific module without one that term is blank, not N/A", () => {
    const specific = moduleOf(annual, "CSAPA301");
    assert.equal(specific.integrated, true);
    assert.deepEqual(specific.terms[0], { assessed: true, parts: { FORMATIVE: 54, INTEGRATED: "blank", COMPREHENSIVE: 54 }, mark: 54 });
  });

  test("a general module is N/A under integrated", () => {
    const general = moduleOf(annual, "GENAM301");
    assert.equal(general.integrated, false);
    const cell = general.terms[0];
    assert.ok(cell.assessed && cell.parts.INTEGRATED === "na");
  });
});

describe("a missing mark", () => {
  const input = sampleReportInput({ kind: "term", terms: 1 });
  // The learner's comprehensive mark in CCMCI301 is not entered yet.
  const term = input.terms[0];
  const row = term.rows[0];
  row.results.CCMCI301 = { cat: null, exam: null, total: null, missing: 1, tvet: { FORMATIVE: 8, INTEGRATED: null, COMPREHENSIVE: null } };
  row.term = { ...row.term, total: null, percentage: null, incomplete: 1 };
  row.position = null;
  const [report] = buildTvetReports(input);

  test("shows as missing, not as not given", () => {
    assert.deepEqual(moduleOf(report, "CCMCI301").terms[0], {
      assessed: true,
      parts: { FORMATIVE: 8, INTEGRATED: "na", COMPREHENSIVE: "missing" },
      mark: null,
    });
  });

  test("makes the report provisional", () => {
    assert.equal(report.provisional, true);
    assert.equal(report.termSummaries[0].total, null);
  });
});

describe("report helpers", () => {
  test("the qualification from the RTQF level and the trade", () => {
    assert.equal(qualificationTitle("Level 3", "Computer System and Architecture"), "TVET Certificate III in Computer System and Architecture");
    assert.equal(qualificationTitle("Level 5", null), "TVET Certificate V");
    assert.equal(rtqfLevel("Level 4"), 4);
    assert.equal(rtqfLevel("Senior 4"), null);
  });

  test("behaviour for the year averages the terms known", () => {
    assert.equal(averageConduct([36, null, 39]), 37.5);
    assert.equal(averageConduct([null, null]), null);
    assert.equal(averageConduct([35, 36, 36]), 35.7);
  });
});

describe("the School Manager's comment from the results (2026-12-16)", () => {
  const [annual] = buildTvetReports(sampleReportInput({ kind: "annual", conduct: [36, 40, 38] }));

  // The sample learner with every module Competent and the year's % set.
  const allCompetent = (percentage: number): TvetReport => ({
    ...annual,
    year: { ...annual.year!, percentage },
    groups: annual.groups.map((group) => ({
      ...group,
      modules: group.modules.map((module) => ({ ...module, annual: { ...module.annual!, decision: "C" as const } })),
    })),
  });

  test("names how many modules are Not Yet Competent", () => {
    assert.equal(suggestedManagerComment(annual), "Needs to improve in 2 modules.");
    const one: TvetReport = {
      ...annual,
      groups: annual.groups.map((group) => ({
        ...group,
        modules: group.modules.map((module) =>
          module.code === "CSACM301" ? { ...module, annual: { ...module.annual!, decision: "C" as const } } : module,
        ),
      })),
    };
    assert.equal(suggestedManagerComment(one), "Needs to improve in 1 module.");
  });

  test("goes by the % when every module is Competent", () => {
    assert.equal(suggestedManagerComment(allCompetent(80)), "Excellent performance. Keep it up.");
    assert.equal(suggestedManagerComment(allCompetent(79.99)), "Very good work.");
    assert.equal(suggestedManagerComment(allCompetent(70)), "Very good work.");
    assert.equal(suggestedManagerComment(allCompetent(69.99)), "Good work. Aim higher.");
  });

  test("none without a %", () => {
    assert.equal(suggestedManagerComment({ ...annual, year: { ...annual.year!, percentage: null } }), null);
  });

  test("a term's report goes by the year-so-far decisions and that term's %", () => {
    const [term] = buildTvetReports(sampleReportInput({ kind: "term", conduct: [36, 40, 38] }));
    const last = term.terms.length - 1;
    const modules = term.groups.flatMap((group) => group.modules);
    const nyc = modules.filter((module) => module.annual?.decision === "NYC").length;
    assert.ok(nyc > 0);
    assert.equal(suggestedManagerComment(term), `Needs to improve in ${nyc} ${nyc === 1 ? "module" : "modules"}.`);

    // A module below its line in the last term alone, but Competent over the
    // year so far, is not counted: only the year-so-far decision is.
    const competentSoFar: TvetReport = {
      ...term,
      termSummaries: term.termSummaries.map((summary, index) => (index === last ? { ...summary, percentage: 72.5 } : summary)),
      groups: term.groups.map((group) => ({
        ...group,
        modules: group.modules.map((module) => ({
          ...module,
          terms: module.terms.map((cell, index) => (index === last && cell.assessed ? { ...cell, mark: 0 } : cell)),
          annual: module.annual ? { ...module.annual, decision: "C" as const } : null,
        })),
      })),
    };
    assert.equal(suggestedManagerComment(competentSoFar), "Very good work.");
  });
});
