// Pure: no Prisma, no "@/" imports, so the unit tests can load it under plain
// node. The database reads are in lib/queries/tvet.ts (`getTvetReports`).

import {
  TVET_KINDS,
  passLineFor,
  shownAnnualPercent,
  type AssessmentKindName,
  type ModuleKindName,
  type ModuleYear,
  type PassLines,
  type StudentTermResult,
  type SubjectResult,
  type TvetKindName,
} from "./marks.ts";

/**
 * The learner's assessment report for a TVET level (TVET Studies stage 3,
 * 2026-12-09): what each learner's report shows, worked out from the same
 * term results and year as the Results page, so the two always agree.
 *
 * Its content follows RTB's report: modules grouped by kind, each with its
 * weight, then per term the formative (F), integrated (I) and comprehensive
 * (C) parts and the term mark; on the annual report the annual average, %,
 * re-assessment and decision (C / NYC); per term and for the year the weights
 * assessed, total, % and position; and behaviour out of 40. A term's report
 * shows that term and the ones before it; the annual report adds the year.
 */

/** One term of the level, as `getClassResults` read it. */
export type TvetReportTermInput = {
  term: { id: string; name: string };
  subjects: {
    id: string;
    name: string;
    code: string | null;
    maxMarks: number;
    kind: ModuleKindName | null;
    /** Its sheet has a test this term. */
    assessed: boolean;
    /** The kinds of test its sheet has this term. */
    kinds: AssessmentKindName[];
  }[];
  rows: {
    studentId: string;
    results: Record<string, SubjectResult | null>;
    term: StudentTermResult;
    position: number | null;
  }[];
  /** Learners in the level that term: the "of" in a position. */
  size: number;
  /** Behaviour out of 40, by learner; null when not printed. */
  conduct: ReadonlyMap<string, number> | null;
};

/** The level's year, as `getClassYear` worked it out. */
export type TvetReportYearInput = {
  modules: { id: string; weight: number; assessed: boolean }[];
  rows: {
    studentId: string;
    cells: Record<string, { year: ModuleYear; reassessment: number | null; decision: "C" | "NYC" | null }>;
    year: StudentTermResult;
    position: number | null;
    notYetCompetent: number;
  }[];
  size: number;
};

/**
 * A part of a term mark: the figure; "missing", a test given but not marked;
 * "blank", no test of the kind that term; "na", integrated assessment on a
 * complementary or general module, which never has one (as the sample prints).
 */
export type TvetPart = number | "missing" | "blank" | "na";

export type TvetReportCell =
  /** Not assessed that term, or the learner was not in the level then. */
  | { assessed: false }
  | { assessed: true; parts: Record<TvetKindName, TvetPart>; mark: number | null };

export type TvetReportModule = {
  id: string;
  code: string | null;
  name: string;
  weight: number;
  passLine: number;
  /** Only specific modules take integrated assessment; the rest print N/A there every term (2026-12-10). */
  integrated: boolean;
  /** One per term on the report, in order. */
  terms: TvetReportCell[];
  /**
   * The year so far: over every term on the report, so a term's report shows
   * the annual figures as they stand after it (2026-12-09, "progressive").
   * Null when the module has no annual figure for the learner.
   */
  annual: {
    average: number | null;
    percent: number | null;
    reassessment: number | null;
    decision: "C" | "NYC" | null;
    provisional: boolean;
  } | null;
};

export type TvetReportGroup = { kind: ModuleKindName | null; title: string; modules: TvetReportModule[] };

export type TvetReportSummary = {
  /** The weights of the modules assessed: what the total is out of. */
  possible: number;
  total: number | null;
  percentage: number | null;
  position: number | null;
  size: number;
  /** Behaviour out of 40; null when not printed or not known. */
  conduct: number | null;
};

export type TvetReport = {
  studentId: string;
  kind: "term" | "annual";
  terms: { id: string; name: string }[];
  groups: TvetReportGroup[];
  termSummaries: TvetReportSummary[];
  /** The year so far, over the report's terms (a term's report too). */
  year: (TvetReportSummary & { notYetCompetent: number }) | null;
  /** Behaviour is printed (the school uses Discipline). */
  showConduct: boolean;
  passLines: PassLines;
  /** A mark is still missing somewhere on the report. */
  provisional: boolean;
};

const GROUPS: { kind: ModuleKindName | null; title: string }[] = [
  { kind: "COMPLEMENTARY", title: "Complementary modules" },
  { kind: "GENERAL", title: "General modules" },
  { kind: "SPECIFIC", title: "Specific modules" },
  { kind: null, title: "Other modules" },
];

/** The behaviour out of 40 for the year: the average of the terms known, one decimal. */
export function averageConduct(scores: (number | null)[]): number | null {
  const known = scores.filter((score): score is number => score !== null);
  if (known.length === 0) return null;
  return Math.round((known.reduce((sum, score) => sum + score, 0) / known.length) * 10) / 10;
}

/** "Level 4" -> 4; null for a name it cannot read. */
export function rtqfLevel(level: string): number | null {
  const match = /^Level (\d+)$/.exec(level.trim());
  return match ? Number(match[1]) : null;
}

const ROMAN: Record<number, string> = { 1: "I", 2: "II", 3: "III", 4: "IV", 5: "V", 6: "VI", 7: "VII" };

/** "TVET Certificate IV in Software Development", as RTB names the qualification. */
export function qualificationTitle(level: string, trade: string | null): string {
  const number = rtqfLevel(level);
  const certificate = number && ROMAN[number] ? `TVET Certificate ${ROMAN[number]}` : "TVET Certificate";
  return trade ? `${certificate} in ${trade}` : certificate;
}

/** Whether a module of this kind takes integrated assessment: specific modules only (2026-12-10). */
export function takesIntegrated(kind: ModuleKindName | null) {
  return kind === "SPECIFIC";
}

function cellFor(
  subject: TvetReportTermInput["subjects"][number] | undefined,
  row: TvetReportTermInput["rows"][number] | undefined,
  integrated: boolean,
): TvetReportCell {
  if (!subject?.assessed || !row) return { assessed: false };
  const result = row.results[subject.id] ?? null;

  const parts = {} as Record<TvetKindName, TvetPart>;
  for (const kind of TVET_KINDS) {
    if (!subject.kinds.includes(kind)) {
      parts[kind] = kind === "INTEGRATED" && !integrated ? "na" : "blank";
      continue;
    }
    const value = result?.tvet?.[kind] ?? null;
    parts[kind] = value === null ? "missing" : value;
  }

  return { assessed: true, parts, mark: result?.total ?? null };
}

/**
 * Every learner's report, in the order of `studentIds`. A module is listed
 * when it was assessed in at least one of the report's terms; within its kind,
 * by code, then title.
 */
/**
 * The School Manager's comment from the learner's results, printed when none
 * is typed on the Remarks page (the school's rules, 2026-12-16):
 *
 * - any module Not Yet Competent: "Needs to improve in N module(s)."
 * - else 80% or above: "Excellent performance. Keep it up."
 * - else 70% or above: "Very good work."
 * - else: "Good work. Aim higher."
 *
 * Not Yet Competent is each module's decision as the report prints it: on
 * the annual report the year's (with its re-assessment), on a term's report
 * the year so far, over that term and the ones before it (the school,
 * 2026-12-16; a single term's mark had flagged many modules NYC). The % is
 * the year's on the annual report and that term's on a term's report. Null
 * when there is no % to go by. Worked out at each download, never stored.
 */
export function suggestedManagerComment(report: TvetReport): string | null {
  const modules = report.groups.flatMap((group) => group.modules);
  const percentage =
    report.kind === "annual"
      ? (report.year?.percentage ?? null)
      : (report.termSummaries[report.terms.length - 1]?.percentage ?? null);
  const notYetCompetent = modules.filter((module) => module.annual?.decision === "NYC").length;

  if (percentage === null) return null;
  if (notYetCompetent > 0) {
    return `Needs to improve in ${notYetCompetent} ${notYetCompetent === 1 ? "module" : "modules"}.`;
  }
  if (percentage >= 80) return "Excellent performance. Keep it up.";
  if (percentage >= 70) return "Very good work.";
  return "Good work. Aim higher.";
}

export function buildTvetReports(input: {
  kind: "term" | "annual";
  terms: TvetReportTermInput[];
  year: TvetReportYearInput | null;
  passLines: PassLines;
  studentIds: string[];
}): TvetReport[] {
  const { terms, passLines } = input;
  // The year over the report's terms, on a term's report as on the annual one.
  const year = input.year;
  const showConduct = terms.some((term) => term.conduct !== null);

  // Each module once, as its latest assessed term (else its latest) has it.
  const modules = new Map<string, TvetReportTermInput["subjects"][number]>();
  for (const { subjects } of terms) {
    for (const subject of subjects) {
      const known = modules.get(subject.id);
      if (!known || subject.assessed || !known.assessed) modules.set(subject.id, subject);
    }
  }
  const listed = [...modules.values()]
    .filter((module) => terms.some(({ subjects }) => subjects.some((subject) => subject.id === module.id && subject.assessed)))
    .sort((a, b) => (a.code ?? a.name).localeCompare(b.code ?? b.name) || a.name.localeCompare(b.name));

  const yearWeights = new Map(year?.modules.map((module) => [module.id, module.weight]) ?? []);
  const termRows = terms.map((term) => new Map(term.rows.map((row) => [row.studentId, row])));
  const yearRows = new Map(year?.rows.map((row) => [row.studentId, row]) ?? []);

  return input.studentIds.map((studentId) => {
    const yearRow = yearRows.get(studentId) ?? null;

    const reportModules: TvetReportModule[] = listed.map((module) => {
      const cell = yearRow?.cells[module.id] ?? null;
      return {
        id: module.id,
        code: module.code,
        name: module.name,
        weight: yearWeights.get(module.id) ?? module.maxMarks,
        passLine: passLineFor(module.kind, passLines),
        integrated: takesIntegrated(module.kind),
        terms: terms.map((term, index) =>
          cellFor(
            term.subjects.find((subject) => subject.id === module.id),
            termRows[index].get(studentId),
            takesIntegrated(module.kind),
          ),
        ),
        annual: year
          ? cell
            ? {
                average: cell.year.average,
                percent: cell.year.percent === null ? null : shownAnnualPercent(cell.year.percent),
                reassessment: cell.reassessment,
                decision: cell.decision,
                provisional: cell.year.provisional,
              }
            : null
          : null,
      };
    });

    const groups = GROUPS.map(({ kind, title }) => ({
      kind,
      title,
      modules: reportModules.filter((module) => (modules.get(module.id)?.kind ?? null) === kind),
    })).filter((group) => group.modules.length > 0);

    const termSummaries: TvetReportSummary[] = terms.map((term, index) => {
      const row = termRows[index].get(studentId);
      return {
        possible: row?.term.possible ?? 0,
        total: row?.term.total ?? null,
        percentage: row?.term.percentage ?? null,
        position: row?.position ?? null,
        size: term.size,
        conduct: term.conduct?.get(studentId) ?? null,
      };
    });

    const yearSummary = year
      ? {
          possible: yearRow?.year.possible ?? 0,
          total: yearRow?.year.total ?? null,
          percentage: yearRow?.year.percentage ?? null,
          position: yearRow?.position ?? null,
          size: year.size,
          conduct: averageConduct(termSummaries.map((summary) => summary.conduct)),
          notYetCompetent: yearRow?.notYetCompetent ?? 0,
        }
      : null;

    // Missing marks: a term counted for the learner but incomplete, or (for
    // the year) a module still provisional.
    const provisional =
      terms.some((_, index) => (termRows[index].get(studentId)?.term.incomplete ?? 0) > 0) ||
      (yearSummary !== null && (yearRow?.year.incomplete ?? 0) > 0);

    return {
      studentId,
      kind: input.kind,
      terms: terms.map(({ term }) => term),
      groups,
      termSummaries,
      year: yearSummary,
      showConduct,
      passLines,
      provisional,
    };
  });
}
