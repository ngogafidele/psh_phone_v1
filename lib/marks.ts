// Pure: no Prisma, no "@/" imports, so the unit tests can load it under plain
// node and the mark grid can use it in the browser.

/**
 * Marks arithmetic (Studies, 2026-10-26).
 *
 * A mark sheet is one class's subject for one term. It carries the subject's
 * maximum for the term (`maxMarks`) and the share of it the CATs carry
 * (`catPercent`); the exam carries the rest. A teacher gives any number of
 * CATs and one exam, each out of a maximum of their choosing, and a student's
 * term result scales them:
 *
 *   CAT part  = (sum of CAT scores / sum of CAT maximums) x CAT share
 *   exam part = (exam score / exam maximum) x exam share
 *   total     = CAT part + exam part, out of maxMarks
 *
 * A result counts only when complete: every test on the sheet marked, and the
 * sheet holding what its weights need (a CAT when CATs carry marks, an exam
 * when the exam does). Nothing here is stored; it is worked out from the
 * marks each time, so it cannot drift from them.
 */

export type AssessmentKindName = "CAT" | "EXAM" | TvetKindName;

/** TVET's three kinds of assessment (2026-12-09). */
export type TvetKindName = "FORMATIVE" | "INTEGRATED" | "COMPREHENSIVE";

export const TVET_KINDS = ["FORMATIVE", "INTEGRATED", "COMPREHENSIVE"] as const satisfies readonly TvetKindName[];

/** Their names, in full as RTB's reports give them (2026-12-10). */
export const TVET_KIND_LABEL: Record<TvetKindName, string> = {
  FORMATIVE: "Formative assessment",
  INTEGRATED: "Integrated assessment",
  COMPREHENSIVE: "Comprehensive assessment",
};

/**
 * The kinds of assessment a module takes: integrated assessment is for
 * specific modules only; complementary and general modules (and a module with
 * no kind yet) take formative and comprehensive (2026-12-10).
 */
export function tvetKindsFor(moduleKind: "COMPLEMENTARY" | "GENERAL" | "SPECIFIC" | null): TvetKindName[] {
  return moduleKind === "SPECIFIC" ? [...TVET_KINDS] : TVET_KINDS.filter((kind) => kind !== "INTEGRATED");
}

/** A sheet's marking scheme (MarkScheme). */
export type SchemeName = "CAT_EXAM" | "TVET";

/**
 * The share of a subject's marks the CATs carry when a sheet is opened; the
 * exam carries the rest. 50/50 for every school for now (2026-10-26); each
 * sheet keeps a copy, so changing this later leaves earlier terms as they were.
 */
export const DEFAULT_CAT_PERCENT = 50;

export type SheetWeights = {
  maxMarks: number;
  catPercent: number;
  /** Absent means CAT_EXAM, as every sheet was before TVET. */
  scheme?: SchemeName;
};

export type SheetTest = { id: string; kind: AssessmentKindName; maxScore: number };

export type SubjectResult = {
  /** The CAT part, scaled to its share; null until every CAT is marked. */
  cat: number | null;
  /** The exam part, scaled to its share; null until the exam is marked. */
  exam: number | null;
  /** Out of maxMarks; null unless complete. */
  total: number | null;
  /**
   * Tests with no mark that keep the result from counting. On a TVET sheet a
   * blank counts only while the learner has no mark at all there.
   */
  missing: number;
  /** TVET only: how many of the sheet's tests this learner has a mark for. */
  marked?: number;
  /**
   * A TVET sheet's three parts, each scaled to the module's weight; null
   * until the learner has a mark in one test of that kind (only those sat
   * count), or when the sheet has none of that kind. Absent on a CAT/exam
   * sheet.
   */
  tvet?: Record<TvetKindName, number | null>;
};

/** What the CATs and the exam are each out of on this sheet. */
export function sheetShares(weights: SheetWeights) {
  const cat = (weights.maxMarks * weights.catPercent) / 100;
  return { cat, exam: weights.maxMarks - cat };
}

/** Rounded for display and for adding up: one decimal place. */
export function roundMark(value: number) {
  return Math.round(value * 10) / 10;
}

/**
 * Why a sheet cannot yet give anyone a result, or null when its tests are
 * enough: a CAT when the CATs carry marks, and an exam when the exam does.
 */
export function sheetGap(weights: SheetWeights, tests: SheetTest[]): string | null {
  if (weights.scheme === "TVET") return tvetSheetGap(tests);

  const shares = sheetShares(weights);
  const needsCat = shares.cat > 0 && !tests.some((test) => test.kind === "CAT");
  const needsExam = shares.exam > 0 && !tests.some((test) => test.kind === "EXAM");

  if (needsCat && needsExam) return "No CAT or exam yet";
  if (needsCat) return "No CAT yet";
  if (needsExam) return "No exam yet";
  return null;
}

/** One student's result on one sheet, from their scores by test id. */
export function subjectResult(
  weights: SheetWeights,
  tests: SheetTest[],
  scores: ReadonlyMap<string, number>,
): SubjectResult {
  if (weights.scheme === "TVET") return tvetSubjectResult(weights.maxMarks, tests, scores);

  const shares = sheetShares(weights);
  const cats = tests.filter((test) => test.kind === "CAT");
  const exam = tests.find((test) => test.kind === "EXAM") ?? null;

  const missing = tests.filter((test) => !scores.has(test.id)).length;

  let cat: number | null = null;
  if (shares.cat === 0) {
    cat = 0;
  } else if (cats.length > 0 && cats.every((test) => scores.has(test.id))) {
    const scored = cats.reduce((sum, test) => sum + scores.get(test.id)!, 0);
    const possible = cats.reduce((sum, test) => sum + test.maxScore, 0);
    cat = (scored / possible) * shares.cat;
  }

  let examPart: number | null = null;
  if (shares.exam === 0) {
    examPart = 0;
  } else if (exam && scores.has(exam.id)) {
    examPart = (scores.get(exam.id)! / exam.maxScore) * shares.exam;
  }

  const complete = missing === 0 && cat !== null && examPart !== null;

  return {
    cat: cat === null ? null : roundMark(cat),
    exam: examPart === null ? null : roundMark(examPart),
    total: complete ? roundMark(cat! + examPart!) : null,
    missing,
  };
}

export type StudentTermResult = {
  /** Sum of the subject totals; null unless every subject is complete. */
  total: number | null;
  /** Sum of the subjects' maximums. */
  possible: number;
  /** total / possible as a percentage, one decimal; null unless complete. */
  percentage: number | null;
  /** Subjects without a complete result for this student. */
  incomplete: number;
};

/** A student's term from their result in each subject. */
export function termResult(
  subjects: { maxMarks: number; total: number | null }[],
): StudentTermResult {
  const possible = subjects.reduce((sum, subject) => sum + subject.maxMarks, 0);
  const incomplete = subjects.filter((subject) => subject.total === null).length;

  if (subjects.length === 0 || incomplete > 0) {
    return { total: null, possible, percentage: null, incomplete };
  }

  const total = roundMark(subjects.reduce((sum, subject) => sum + subject.total!, 0));
  return { total, possible, percentage: roundMark((total / possible) * 100), incomplete: 0 };
}

/**
 * Class positions by percentage, highest first. Equal percentages share a
 * position and the next one skips (1, 2, 2, 4). Students without a complete
 * term are not placed. Returns the position for each key.
 */
export function positions<K>(entries: { key: K; percentage: number | null }[]): Map<K, number> {
  const ranked = entries
    .filter((entry): entry is { key: K; percentage: number } => entry.percentage !== null)
    .sort((a, b) => b.percentage - a.percentage);

  const result = new Map<K, number>();
  ranked.forEach((entry, index) => {
    const previous = ranked[index - 1];
    result.set(
      entry.key,
      previous && previous.percentage === entry.percentage ? result.get(previous.key)! : index + 1,
    );
  });

  return result;
}

/**
 * A score typed into the grid: blank is "not entered" (null); otherwise a
 * whole number from 0 to the test's maximum, or an error message.
 */
export function parseScore(
  text: string,
  maxScore: number,
): { ok: true; score: number | null } | { ok: false; error: string } {
  const trimmed = text.trim();

  if (trimmed === "") return { ok: true, score: null };
  if (!/^\d+$/.test(trimmed)) return { ok: false, error: "A whole number" };

  const score = Number(trimmed);
  if (score > maxScore) return { ok: false, error: `At most ${maxScore}` };

  return { ok: true, score };
}

/** The default name of the next test of a kind: "CAT 3", "Exam", or "Formative assessment 2". */
export function nextTestTitle(kind: AssessmentKindName, existingTitles: string[]) {
  if (kind === "EXAM") return "Exam";

  const base = kind === "CAT" ? "CAT" : TVET_KIND_LABEL[kind];
  const taken = new Set(existingTitles.map((title) => title.trim().toLowerCase()));
  let n = 1;
  while (taken.has(`${base.toLowerCase()} ${n}`)) n += 1;
  return `${base} ${n}`;
}

/**
 * A sheet's tests in a few words, for a class's marking progress (its page
 * and download): "2 CATs · Exam", or for TVET "2 Formative assessments · 1
 * Comprehensive assessment".
 * Null when the sheet has none.
 */
export function testsSummary(kinds: AssessmentKindName[]): string | null {
  const count = (kind: AssessmentKindName) => kinds.filter((entry) => entry === kind).length;
  const cats = count("CAT");
  const parts = [
    cats > 0 ? `${cats} ${cats === 1 ? "CAT" : "CATs"}` : null,
    count("EXAM") > 0 ? "Exam" : null,
    ...TVET_KINDS.map((kind) =>
      count(kind) > 0 ? `${count(kind)} ${TVET_KIND_LABEL[kind]}${count(kind) === 1 ? "" : "s"}` : null,
    ),
  ].filter((part): part is string => part !== null);

  return parts.length > 0 ? parts.join(" · ") : null;
}

// ---------------------------------------------------------------------------
// TVET (2026-12-09)
//
// A TVET sheet is out of the module's weight (credits x 10). Its tests are of
// three kinds; several of a kind are added together and scaled to the weight,
// as CATs are:
//
//   kind part = (sum of the kind's scores / sum of its maximums) x weight
//   term mark = the average of the parts of the kinds the sheet has,
//               rounded to a whole number (half up)
//
// Formative and Comprehensive are expected each term the module is assessed;
// Integrated is optional, and for specific modules only (`tvetKindsFor`). A module counts in a
// term only when its sheet has a test. The term's percentage is the sum of the
// term marks over the weights of the modules assessed that term, to two
// decimals; the year's, the sum of each module's annual average over the
// weights of every module assessed in the year. A module's annual average is
// each kind's average over the terms it was given, averaged and rounded to a
// whole number (`tvetModuleYear`); its annual percentage is that over its
// weight. These reproduce the sample learner's report (57.28%, 51.61%,
// 64.16%, and every module's annual average but English's, which does not
// follow from its own marks).
// ---------------------------------------------------------------------------

/** Half up to a whole number (12.5 -> 13), as the sample report rounds. */
export function roundWhole(value: number) {
  return Math.floor(value + 0.5 + 1e-9);
}

/** Two decimal places, for a TVET term or year percentage. */
export function roundPercent(value: number) {
  return Math.round(value * 100 + 1e-9) / 100;
}

/**
 * A module's annual % as shown on the report, the module's page and its
 * download: one decimal, a half rounding up (the school, 2026-12-16). Whole
 * numbers showed 69.5% as 70 beside NYC under a 70% line. The decision still
 * uses the exact figure (`moduleDecision`); this is for display only. Rounded
 * from the exact %, never from an already rounded one.
 */
export function shownAnnualPercent(percent: number) {
  return Math.round(percent * 10 + 1e-9) / 10;
}

/** Why a TVET sheet cannot yet give anyone a mark, or null. */
export function tvetSheetGap(tests: SheetTest[]): string | null {
  // The mark averages the kinds the sheet has (the user, 2026-12-16): a
  // formative with no comprehensive, or the other way round, still gives one.
  return tests.some((test) => TVET_KINDS.includes(test.kind as TvetKindName)) ? null : "No assessment yet";
}

/** One learner's mark on a TVET sheet out of `weight`. */
export function tvetSubjectResult(
  weight: number,
  tests: SheetTest[],
  scores: ReadonlyMap<string, number>,
): SubjectResult {
  // Every kind counts only the tests the learner sat (the user, 2026-12-16):
  // a blank test is left out of its part, and a kind they sat none of is left
  // out of their average. Each part is scaled to the module weight, so the
  // average of the parts they have is still out of the weight. A learner with
  // no mark at all has no mark (and `hasNoMarks` leaves the module out for
  // them); `missing` then counts the sheet's tests.
  const sat = (test: SheetTest) => scores.has(test.id);
  const parts = {} as Record<TvetKindName, number | null>;

  for (const kind of TVET_KINDS) {
    const counted = tests.filter((test) => test.kind === kind && sat(test));
    if (counted.length === 0) {
      parts[kind] = null;
      continue;
    }
    const scored = counted.reduce((sum, test) => sum + scores.get(test.id)!, 0);
    const possible = counted.reduce((sum, test) => sum + test.maxScore, 0);
    parts[kind] = (scored / possible) * weight;
  }

  const had = TVET_KINDS.filter((kind) => parts[kind] !== null);
  const missing = had.length === 0 ? tests.length : 0;
  const complete = had.length > 0 && tvetSheetGap(tests) === null;
  const total = complete
    ? roundWhole(had.reduce((sum, kind) => sum + parts[kind]!, 0) / had.length)
    : null;

  return {
    cat: null,
    exam: null,
    total,
    missing,
    marked: tests.filter(sat).length,
    tvet: {
      FORMATIVE: parts.FORMATIVE === null ? null : roundMark(parts.FORMATIVE),
      INTEGRATED: parts.INTEGRATED === null ? null : roundMark(parts.INTEGRATED),
      COMPREHENSIVE: parts.COMPREHENSIVE === null ? null : roundMark(parts.COMPREHENSIVE),
    },
  };
}

/**
 * A TVET module the learner has no mark in at all (the user, 2026-12-16): it
 * is left out of their term and year, so their other modules still count.
 * Since any mark gives a TVET module mark, no module holds a learner back.
 */
export function hasNoMarks(result: SubjectResult | null | undefined): boolean {
  return result?.marked === 0;
}

/**
 * A learner's TVET term: only modules assessed that term (their sheet has a
 * test) and, for this learner, not without any mark (`hasNoMarks`) count.
 * Incomplete when any of those has no mark for them.
 */
export function tvetTermResult(
  modules: { weight: number; assessed: boolean; total: number | null }[],
): StudentTermResult {
  const assessed = modules.filter((module) => module.assessed);
  const possible = assessed.reduce((sum, module) => sum + module.weight, 0);
  const incomplete = assessed.filter((module) => module.total === null).length;

  if (assessed.length === 0 || incomplete > 0) {
    return { total: null, possible, percentage: null, incomplete };
  }

  const total = assessed.reduce((sum, module) => sum + module.total!, 0);
  return { total, possible, percentage: roundPercent((total / possible) * 100), incomplete: 0 };
}

export type ModuleYear = {
  /** Terms the module was assessed in. */
  assessedTerms: number;
  /** The rounded average of the term marks so far; null when none. */
  average: number | null;
  /** average / weight x 100, unrounded; null when no average. */
  percent: number | null;
  /** An assessed term still has no mark for this learner. */
  provisional: boolean;
};

/**
 * One term of a module for one learner, for the year: whether the module was
 * assessed that term, whether the learner's mark is complete, and the parts
 * given (each kind's part, scaled to the weight). A CAT/exam sheet in a TVET
 * level (opened before TVET marks) gives its total as a single part.
 */
export type ModuleTerm = {
  assessed: boolean;
  complete: boolean;
  parts: Partial<Record<string, number>>;
};

/** A learner's term in a module as a ModuleTerm. */
export function moduleTerm(assessed: boolean, result: SubjectResult | null): ModuleTerm {
  if (!assessed || !result) return { assessed, complete: false, parts: {} };
  const complete = result.total !== null;
  if (!result.tvet) return { assessed, complete, parts: complete ? { TOTAL: result.total! } : {} };
  const parts: Partial<Record<string, number>> = {};
  for (const kind of TVET_KINDS) {
    const part = result.tvet[kind];
    if (part !== null) parts[kind] = part;
  }
  return { assessed, complete, parts };
}

/**
 * A learner's year in one module. As the sample report works it out ("Module
 * Annual Average: (average of Formative + average of Integrated + average of
 * Comprehensive)"): each kind's average over the terms it was given, then
 * the average of those, rounded to a whole number. Only complete terms
 * count; an assessed term still missing a mark makes the year provisional.
 */
export function tvetModuleYear(weight: number, terms: ModuleTerm[]): ModuleYear {
  const assessed = terms.filter((term) => term.assessed);
  const complete = assessed.filter((term) => term.complete);

  const byKind = new Map<string, number[]>();
  for (const term of complete) {
    for (const [kind, part] of Object.entries(term.parts)) {
      if (part === undefined) continue;
      byKind.set(kind, [...(byKind.get(kind) ?? []), part]);
    }
  }
  const kindAverages = [...byKind.values()].map((parts) => parts.reduce((sum, part) => sum + part, 0) / parts.length);
  const average =
    kindAverages.length === 0
      ? null
      : roundWhole(kindAverages.reduce((sum, value) => sum + value, 0) / kindAverages.length);

  return {
    assessedTerms: assessed.length,
    average,
    percent: average === null ? null : (average / weight) * 100,
    provisional: complete.length < assessed.length,
  };
}

/** A learner's year: the annual averages over the weights of modules assessed. */
export function tvetYearResult(
  modules: { weight: number; year: ModuleYear }[],
): StudentTermResult {
  const assessed = modules.filter((module) => module.year.assessedTerms > 0);
  const possible = assessed.reduce((sum, module) => sum + module.weight, 0);
  const incomplete = assessed.filter((module) => module.year.average === null || module.year.provisional).length;

  if (assessed.length === 0 || incomplete > 0) {
    return { total: null, possible, percentage: null, incomplete };
  }

  const total = assessed.reduce((sum, module) => sum + module.year.average!, 0);
  return { total, possible, percentage: roundPercent((total / possible) * 100), incomplete: 0 };
}

export type ModuleKindName = "COMPLEMENTARY" | "GENERAL" | "SPECIFIC";

export type PassLines = { complementary: number; general: number; specific: number };

/** RTB's lines, every TVET school's until it changes them (2026-12-09). */
export const DEFAULT_PASS_LINES: PassLines = { complementary: 50, general: 50, specific: 70 };

/** A module's pass line; one with no kind yet takes the general line. */
export function passLineFor(kind: ModuleKindName | null, lines: PassLines) {
  if (kind === "COMPLEMENTARY") return lines.complementary;
  if (kind === "SPECIFIC") return lines.specific;
  return lines.general;
}

/** The annual % is below the line, so a re-assessment may be entered. */
export function needsReassessment(percent: number | null, passLine: number) {
  return percent !== null && percent < passLine;
}

/**
 * C (Competent) or NYC (Not Yet Competent): the re-assessment when there is
 * one, else the annual %, against the pass line. Null with no annual mark.
 */
export function moduleDecision(
  percent: number | null,
  reassessment: number | null,
  passLine: number,
): "C" | "NYC" | null {
  if (percent === null) return null;
  if (percent >= passLine) return "C";
  if (reassessment === null) return "NYC";
  return reassessment >= passLine ? "C" : "NYC";
}

/** A typed re-assessment: blank clears it; else a whole number 0-100. */
export function parsePercent(
  text: string,
): { ok: true; percent: number | null } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: true, percent: null };
  if (!/^\d+$/.test(trimmed)) return { ok: false, error: "A whole number" };
  const percent = Number(trimmed);
  if (percent > 100) return { ok: false, error: "At most 100" };
  return { ok: true, percent };
}
