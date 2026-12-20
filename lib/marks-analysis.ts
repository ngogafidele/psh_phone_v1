// Pure: no Prisma, no "@/" imports, so the unit tests can load it under plain
// node, and the page, its charts and the PDF all read the same figures.
import {
  DEFAULT_PASS_LINES,
  passLineFor,
  subjectResult,
  type AssessmentKindName,
  type ModuleKindName,
  type PassLines,
  type SheetWeights,
} from "./marks.ts";

/**
 * Charts that analyse marks (2026-12-16). Everything here is worked out from
 * the marks each time, never stored, exactly as results are.
 *
 * A student's figures count only once their result is complete (every test
 * marked), so a half-marked sheet does not drag the average down; how many
 * are left out is said beside the charts. A test's own average is the
 * exception: it takes everyone marked in that test.
 *
 * The pass line is the module's at a TVET school (by its kind, the school's
 * lines for the year). General Education has no pass line of its own, so the
 * charts measure against half marks, 50%.
 */

export const GENERAL_PASS_LINE = 50;

/**
 * The line a sheet is measured against: a TVET module's by its kind (the
 * school's lines for the year, else RTB's), and 50% anywhere else.
 */
export function sheetPassLine(
  scheme: SheetWeights["scheme"],
  kind: ModuleKindName | null,
  lines: PassLines | null,
) {
  return scheme === "TVET" ? passLineFor(kind, lines ?? DEFAULT_PASS_LINES) : GENERAL_PASS_LINE;
}

export type AnalysisStat = { label: string; value: string; hint: string | null };

/**
 * How a bar stands against the pass line: wholly at or above it, wholly
 * below, a band the line falls inside, or a bar with no standing (a test with
 * no marks yet).
 */
export type BarTone = "above" | "below" | "mixed" | "plain";

export type AnalysisBar = {
  label: string;
  value: number;
  tone: BarTone;
  /** What a tooltip and the PDF say under the label, e.g. "4 students". */
  detail: string;
};

export type AnalysisChart = {
  id: string;
  title: string;
  description: string;
  /** "count": how many students; "percent": 0 to 100. */
  scale: "count" | "percent";
  /**
   * "columns": upright bars, for short labels (bands, tests, terms); "rows":
   * bars across, one per line, for names too long to sit under a bar.
   */
  layout: "columns" | "rows";
  /** What a bar is and what its value is, for the table beside the chart. */
  item: string;
  valueLabel: string;
  bars: AnalysisBar[];
  /** The pass line drawn across a percent chart; null on a count chart. */
  line: number | null;
};

export type MarksAnalysis = {
  stats: AnalysisStat[];
  charts: AnalysisChart[];
  /** Who is left out, or null when everyone counts. */
  note: string | null;
  passLine: number;
};

/** One decimal at most, as marks are shown: 76.5, 76. */
export function figure(value: number) {
  const rounded = Math.round(value * 10 + 1e-9) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function percentText(value: number) {
  return `${figure(value)}%`;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function mean(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** The middle value, or the mean of the middle two. */
export function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Ten bands of ten points; 100 falls in the last. */
export const BANDS = Array.from({ length: 10 }, (_, index) => ({
  from: index * 10,
  to: index * 10 + 10,
  label: index === 9 ? "90–100" : `${index * 10}–${index * 10 + 9}`,
}));

export function bandIndex(percent: number) {
  return Math.min(Math.max(Math.floor(percent / 10), 0), 9);
}

/** A band wholly below the line, wholly at or above it, or holding it. */
export function bandTone(band: { from: number; to: number }, passLine: number): BarTone {
  if (band.to <= passLine) return "below";
  if (band.from >= passLine) return "above";
  return "mixed";
}

/** How many of `percents` fall in each band, toned against the pass line. */
export function spreadBars(percents: number[], passLine: number): AnalysisBar[] {
  const counts = BANDS.map(() => 0);
  for (const percent of percents) counts[bandIndex(percent)] += 1;

  return BANDS.map((band, index) => ({
    label: band.label,
    value: counts[index],
    tone: bandTone(band, passLine),
    detail: plural(counts[index], "student", "students"),
  }));
}

/** What the colours of a spread chart mean, for its description. */
export function spreadKey(passLine: number) {
  return `Amber bands are below the pass line (${percentText(passLine)}), blue at or above it${
    passLine % 10 === 0 ? "" : ", grey the band it falls in"
  }.`;
}

// ---------------------------------------------------------------------------
// One subject's mark sheet: one class, one term.

export type SheetAnalysisInput = {
  weights: SheetWeights;
  tests: { id: string; kind: AssessmentKindName; title: string; maxScore: number }[];
  /** The term's roster: only these students count. */
  studentIds: string[];
  /** "testId:studentId" -> score, as the sheet holds them. */
  scores: Readonly<Record<string, number>>;
  passLine: number;
};

/**
 * The tiles and charts for one sheet: average, highest, lowest, median, how
 * many reach the pass line and how many marks are missing; the spread of
 * totals; and each test's average.
 */
export function sheetAnalysis(input: SheetAnalysisInput): MarksAnalysis {
  const { weights, tests, studentIds, scores, passLine } = input;
  const tvet = weights.scheme === "TVET";
  const outOf = weights.maxMarks;

  let missing = 0;
  const totals: number[] = [];

  for (const studentId of studentIds) {
    const own = new Map<string, number>();
    for (const test of tests) {
      const key = `${test.id}:${studentId}`;
      if (key in scores) own.set(test.id, scores[key]);
    }
    const result = subjectResult(weights, tests, own);
    missing += result.missing;
    if (result.total !== null) totals.push(result.total);
  }

  const percentOf = (total: number) => (outOf > 0 ? (total / outOf) * 100 : 0);
  const percents = totals.map(percentOf);
  const passed = percents.filter((percent) => percent >= passLine).length;
  const marked = totals.length;
  const none = marked === 0;

  const markStat = (label: string, total: number | null): AnalysisStat =>
    total === null
      ? { label, value: "—", hint: "No complete marks yet" }
      : { label, value: `${figure(total)} / ${figure(outOf)}`, hint: percentText(percentOf(total)) };

  const stats: AnalysisStat[] = [
    markStat("Average", none ? null : mean(totals)),
    markStat("Highest", none ? null : Math.max(...totals)),
    markStat("Lowest", none ? null : Math.min(...totals)),
    markStat("Median", none ? null : median(totals)),
    {
      label: tvet ? "At or above the pass line" : "50% or more",
      value: none ? "—" : `${passed} of ${marked}`,
      hint: tvet
        ? `Pass line ${percentText(passLine)}`
        : none
          ? "No complete marks yet"
          : `${percentText((passed / marked) * 100)} of those marked`,
    },
    {
      label: "Marks missing",
      value: String(missing),
      hint: `${marked} of ${plural(studentIds.length, "student", "students")} fully marked`,
    },
  ];

  const testWord = tvet ? "assessment" : "test";
  const testBars: AnalysisBar[] = tests.map((test) => {
    const given = studentIds
      .map((studentId) => scores[`${test.id}:${studentId}`])
      .filter((score): score is number => score !== undefined);

    if (given.length === 0 || test.maxScore <= 0) {
      return { label: test.title, value: 0, tone: "plain", detail: "No marks yet" };
    }

    const average = (mean(given) / test.maxScore) * 100;
    return {
      label: test.title,
      value: Math.round(average * 10) / 10,
      tone: average >= passLine ? "above" : "below",
      detail: `Average ${figure(mean(given))} / ${figure(test.maxScore)} · ${given.length} of ${studentIds.length} marked`,
    };
  });

  const charts: AnalysisChart[] = [
    {
      id: "spread",
      title: "Spread of totals",
      description: `How many students scored in each band, as a percentage of ${figure(outOf)}. ${spreadKey(passLine)}`,
      scale: "count",
      layout: "columns",
      item: "Band",
      valueLabel: "Students",
      bars: spreadBars(percents, passLine),
      line: null,
    },
    {
      id: "tests",
      title: `Average per ${testWord}`,
      description: `Each ${testWord}'s average as a percentage of what it is out of, over the students marked in it. The line is the pass line (${percentText(passLine)}).`,
      scale: "percent",
      layout: "columns",
      item: tvet ? "Assessment" : "Test",
      valueLabel: "Average",
      bars: testBars,
      line: passLine,
    },
  ];

  const left = studentIds.length - marked;
  const note =
    left > 0 && studentIds.length > 0
      ? `${plural(left, "student", "students")} without a complete mark ${left === 1 ? "is" : "are"} left out of the average, highest, lowest, median, pass count and spread.`
      : null;

  return { stats, charts, note, passLine };
}

// ---------------------------------------------------------------------------
// A class's results: every subject, for a term or (TVET) the year.

export type ClassAnalysisInput = {
  /** "subject" or "module". */
  subjectWord: string;
  /** Each subject counted: its pass line and its students' complete %s. */
  subjects: { name: string; passLine: number; percents: number[] }[];
  /** Everyone on the roster: their overall %, or null until complete. */
  percentages: (number | null)[];
  /** Each term of the year and its students' overall %s, for "by term". */
  terms: { name: string; percentages: (number | null)[] }[];
  /** "term" or "year": what the overall % is of. */
  period: "term" | "year";
};

/**
 * The tiles and charts for a class: highest, lowest and median overall %,
 * how many reach 50%; each subject's average; the spread of overall %s; and
 * the class average in each term. Overall %s are measured against 50%, since
 * a term or a year has no pass line of its own; each subject against its own.
 */
export function classAnalysis(input: ClassAnalysisInput): MarksAnalysis {
  const { subjectWord, subjects, percentages, terms, period } = input;
  const line = GENERAL_PASS_LINE;
  const roster = percentages.length;
  const placed = percentages.filter((percent): percent is number => percent !== null);
  const none = placed.length === 0;
  const reached = placed.filter((percent) => percent >= line).length;

  const percentStat = (label: string, value: number | null): AnalysisStat =>
    value === null
      ? { label, value: "—", hint: "No complete results yet" }
      : { label, value: percentText(value), hint: null };

  const stats: AnalysisStat[] = [
    percentStat("Highest", none ? null : Math.max(...placed)),
    percentStat("Lowest", none ? null : Math.min(...placed)),
    percentStat("Median", none ? null : median(placed)),
    {
      label: "50% or more",
      value: none ? "—" : `${reached} of ${placed.length}`,
      hint: none ? "No complete results yet" : `${percentText((reached / placed.length) * 100)} of those placed`,
    },
  ];

  const lines = new Set(subjects.map((subject) => subject.passLine));
  const oneLine = lines.size === 1 ? [...lines][0] : null;

  const subjectBars: AnalysisBar[] = subjects.map((subject) => {
    if (subject.percents.length === 0) {
      return { label: subject.name, value: 0, tone: "plain", detail: "No complete results yet" };
    }
    const average = mean(subject.percents);
    return {
      label: subject.name,
      value: Math.round(average * 10) / 10,
      tone: average >= subject.passLine ? "above" : "below",
      detail: `${subject.percents.length} of ${roster} complete${
        oneLine === null ? ` · pass line ${percentText(subject.passLine)}` : ""
      }`,
    };
  });

  const termBars: AnalysisBar[] = terms.map((term) => {
    const done = term.percentages.filter((percent): percent is number => percent !== null);
    if (done.length === 0) {
      return { label: term.name, value: 0, tone: "plain", detail: "No complete results yet" };
    }
    const average = mean(done);
    return {
      label: term.name,
      value: Math.round(average * 10) / 10,
      tone: average >= line ? "above" : "below",
      detail: `${plural(done.length, "student", "students")} placed`,
    };
  });

  const Subject = subjectWord.charAt(0).toUpperCase() + subjectWord.slice(1);
  const charts: AnalysisChart[] = [
    {
      id: "subjects",
      title: `Average per ${subjectWord}`,
      description: `Each ${subjectWord}'s average as a percentage, over the students with a complete result in it. ${
        oneLine === null
          ? `Each ${subjectWord} is measured against its own pass line.`
          : `The line is the pass line (${percentText(oneLine)}).`
      }`,
      scale: "percent",
      layout: "rows",
      item: Subject,
      valueLabel: "Average",
      bars: subjectBars,
      line: oneLine,
    },
    {
      id: "spread",
      title: period === "year" ? "Spread of year percentages" : "Spread of term percentages",
      description: `How many students' ${period} percentage falls in each band. ${spreadKey(line)}`,
      scale: "count",
      layout: "columns",
      item: "Band",
      valueLabel: "Students",
      bars: spreadBars(placed, line),
      line: null,
    },
  ];

  if (terms.length > 0) {
    charts.push({
      id: "terms",
      title: "Class average by term",
      description: `The average term percentage of the students placed in each term. The line is ${percentText(line)}.`,
      scale: "percent",
      layout: "columns",
      item: "Term",
      valueLabel: "Average",
      bars: termBars,
      line,
    });
  }

  const left = roster - placed.length;
  const note =
    left > 0 && roster > 0
      ? `${plural(left, "student", "students")} without complete results ${left === 1 ? "is" : "are"} left out of the highest, lowest, median, 50% count and spread; a ${subjectWord}'s average takes everyone complete in it.`
      : null;

  return { stats, charts, note, passLine: line };
}
