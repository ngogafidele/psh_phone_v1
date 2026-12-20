import {
  DEFAULT_PASS_LINES,
  moduleDecision,
  moduleTerm,
  needsReassessment,
  passLineFor,
  subjectResult,
  tvetModuleYear,
  tvetTermResult,
  tvetYearResult,
  type ModuleKindName,
  type ModuleYear,
  type SheetTest,
  type SubjectResult,
  type TvetKindName,
} from "../../lib/marks.ts";
import type { buildTvetReports } from "../../lib/tvet-report.ts";

/**
 * The sample learner's report (a TVET school's annual report, 2025-2026, L3):
 * each module's weight, then per term its Formative, Integrated and
 * Comprehensive marks (null: not given that term; a term of all nulls: the
 * module was not assessed), its printed annual average, re-assessment and
 * decision. Each kind is entered as one test out of the weight, as printed.
 */
export type F = number | null;
export type Row = {
  code: string;
  kind: ModuleKindName;
  weight: number;
  terms: [F, F, F][];
  annual: number;
  re: number | null;
  decision: "C" | "NYC";
};
const n = null;
export const SAMPLE: Row[] = [
  { code: "CCMCI301", kind: "COMPLEMENTARY", weight: 30, terms: [[8, n, 16], [8, n, 18], [0, n, 20]], annual: 12, re: 50, decision: "C" },
  { code: "CCMEN301", kind: "COMPLEMENTARY", weight: 30, terms: [[20, n, 24], [26, n, 20], [26, n, 24]], annual: 24, re: n, decision: "C" },
  { code: "CCMBC302", kind: "COMPLEMENTARY", weight: 30, terms: [[7, n, 16], [7, n, 22], [0, n, 17]], annual: 12, re: 50, decision: "C" },
  { code: "CCMFT301", kind: "COMPLEMENTARY", weight: 30, terms: [[24, n, 18], [19, n, 14], [15, n, 13]], annual: 17, re: n, decision: "C" },
  { code: "CCMKN301", kind: "COMPLEMENTARY", weight: 30, terms: [[25, n, 21], [21, n, 22], [15, n, 23]], annual: 21, re: n, decision: "C" },
  { code: "CCMCL302", kind: "COMPLEMENTARY", weight: 30, terms: [[25, n, 27], [22, n, 23], [24, n, 17]], annual: 23, re: n, decision: "C" },
  { code: "CCMOL301", kind: "COMPLEMENTARY", weight: 30, terms: [[27, n, 30], [n, n, n], [n, n, n]], annual: 29, re: n, decision: "C" },
  { code: "CCMHE302", kind: "COMPLEMENTARY", weight: 30, terms: [[20, n, 20], [n, n, n], [n, n, n]], annual: 20, re: n, decision: "C" },
  { code: "GENFE301", kind: "GENERAL", weight: 70, terms: [[n, n, n], [35, n, 28], [58, n, 38]], annual: 40, re: n, decision: "C" },
  { code: "GENAM301", kind: "GENERAL", weight: 60, terms: [[23, n, 13], [44, n, 16], [30, n, 42]], annual: 28, re: 53, decision: "C" },
  { code: "GENBE302", kind: "GENERAL", weight: 60, terms: [[15, n, 31], [15, n, 28], [42, n, 26]], annual: 26, re: 50, decision: "C" },
  { code: "AUTTD301", kind: "GENERAL", weight: 50, terms: [[10, n, 28], [22, n, 0], [0, n, 30]], annual: 15, re: 0, decision: "NYC" },
  { code: "CSANF301", kind: "GENERAL", weight: 50, terms: [[37, n, 30], [7, n, 34], [42, n, 30]], annual: 30, re: n, decision: "C" },
  { code: "GENGP302", kind: "GENERAL", weight: 40, terms: [[22, n, 14], [24, n, 17], [10, n, 26]], annual: 19, re: 50, decision: "C" },
  { code: "GENAC302", kind: "GENERAL", weight: 30, terms: [[14, n, 14], [10, n, 10], [15, n, 9]], annual: 12, re: 50, decision: "C" },
  // "Others" on the sample; there is no Others group here, so it is general.
  { code: "PE", kind: "GENERAL", weight: 10, terms: [[8, n, 10], [8, n, 8], [6, n, 8]], annual: 8, re: n, decision: "C" },
  { code: "CSAIA301", kind: "SPECIFIC", weight: 200, terms: [[n, n, n], [n, n, n], [151, n, 151]], annual: 151, re: n, decision: "C" },
  { code: "CSAPA301", kind: "SPECIFIC", weight: 80, terms: [[54, n, 54], [48, n, 25], [39, 78, 48]], annual: 56, re: n, decision: "C" },
  { code: "CSACI301", kind: "SPECIFIC", weight: 80, terms: [[50, n, 40], [46, n, 46], [68, n, 38]], annual: 48, re: 70, decision: "C" },
  { code: "CSAPD301", kind: "SPECIFIC", weight: 60, terms: [[41, n, 41], [29, n, 52], [58, 59, 36]], annual: 48, re: n, decision: "C" },
  { code: "CSACM301", kind: "SPECIFIC", weight: 60, terms: [[28, n, 22], [24, n, 24], [34, n, 40]], annual: 29, re: 60, decision: "NYC" },
  { code: "CSACD301", kind: "SPECIFIC", weight: 50, terms: [[26, n, 25], [41, n, 25], [24, 48, 34]], annual: 35, re: 70, decision: "C" },
  { code: "CSATM301", kind: "SPECIFIC", weight: 50, terms: [[34, n, 37], [33, n, 28], [33, 47, 37]], annual: 38, re: n, decision: "C" },
];
export const KINDS: TvetKindName[] = ["FORMATIVE", "INTEGRATED", "COMPREHENSIVE"];

/** A term of one row as a TVET sheet's tests and this learner's scores. */
export function sheetOf(row: Row, term: number) {
  const tests: SheetTest[] = [];
  const scores = new Map<string, number>();
  row.terms[term].forEach((mark, index) => {
    if (mark === null) return;
    const id = `${row.code}-${term}-${index}`;
    tests.push({ id, kind: KINDS[index], maxScore: row.weight });
    scores.set(id, mark);
  });
  return { tests, scores };
}


/**
 * The sample as `buildTvetReports` takes it, for one learner ("sample"): each
 * term's modules and results, worked out as `getClassResults` does, and for
 * the annual report the year as `getClassYear` does. `terms` cuts the year
 * short, as a term's report does.
 */
export function sampleReportInput(options: {
  kind: "term" | "annual";
  terms?: number;
  conduct?: (number | null)[];
}): Parameters<typeof buildTvetReports>[0] {
  const count = options.terms ?? 3;
  const termIndexes = [...Array(count).keys()];

  const terms = termIndexes.map((term) => {
    const results: Record<string, SubjectResult | null> = {};
    const subjects = SAMPLE.map((row) => {
      const { tests, scores } = sheetOf(row, term);
      results[row.code] =
        tests.length > 0 ? subjectResult({ maxMarks: row.weight, catPercent: 50, scheme: "TVET" }, tests, scores) : null;
      return {
        id: row.code,
        name: `Module ${row.code}`,
        code: row.code,
        maxMarks: row.weight,
        kind: row.kind,
        assessed: tests.length > 0,
        kinds: [...new Set(tests.map((test) => test.kind))],
      };
    });
    const termResult = tvetTermResult(
      subjects.map((subject) => ({ weight: subject.maxMarks, assessed: subject.assessed, total: results[subject.id]?.total ?? null })),
    );
    const conduct = options.conduct?.[term];
    return {
      term: { id: `t${term + 1}`, name: `Term ${term + 1}` },
      subjects,
      rows: [{ studentId: "sample", results, term: termResult, position: termResult.percentage === null ? null : 1 }],
      size: 1,
      conduct: conduct === undefined ? null : new Map(conduct === null ? [] : [["sample", conduct]]),
    };
  });

  const cells: Record<string, { year: ModuleYear; reassessment: number | null; decision: "C" | "NYC" | null }> = {};
  for (const row of SAMPLE) {
    const year = tvetModuleYear(
      row.weight,
      termIndexes.map((term) => moduleTerm(terms[term].subjects.find((subject) => subject.id === row.code)!.assessed, terms[term].rows[0].results[row.code])),
    );
    if (year.assessedTerms === 0) continue;
    const line = passLineFor(row.kind, DEFAULT_PASS_LINES);
    const reassessment = needsReassessment(year.percent, line) ? row.re : null;
    cells[row.code] = { year, reassessment, decision: moduleDecision(year.percent, reassessment, line) };
  }
  const yearResult = tvetYearResult(
    SAMPLE.filter((row) => cells[row.code]).map((row) => ({ weight: row.weight, year: cells[row.code].year })),
  );

  return {
    kind: options.kind,
    terms,
    // The year over the terms given: a term's report has it too (progressive).
    year: {
      modules: SAMPLE.map((row) => ({ id: row.code, weight: row.weight, assessed: Boolean(cells[row.code]) })),
      rows: [
        {
          studentId: "sample",
          cells,
          year: yearResult,
          position: yearResult.percentage === null ? null : 1,
          notYetCompetent: Object.values(cells).filter((cell) => cell.decision === "NYC").length,
        },
      ],
      size: 1,
    },
    passLines: DEFAULT_PASS_LINES,
    studentIds: ["sample"],
  };
}
