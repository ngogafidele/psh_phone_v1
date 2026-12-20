import { classAnalysis, sheetPassLine, type MarksAnalysis } from "@/lib/marks-analysis";
import type { PassLines } from "@/lib/marks";
import type { ClassResults } from "@/lib/queries/marks";
import type { ClassYear, LoadedTerm } from "@/lib/queries/tvet";

/**
 * A class's Results analysis (2026-12-16), from what its page and download
 * already read: one term's results, or a TVET level's year, plus every term
 * of the year (`loadTerms`) for the class average by term. Shared by the page
 * and its PDF, so the two cannot disagree. Only who manages Studies sees it.
 */

const percentOf = (total: number | null | undefined, outOf: number) =>
  total === null || total === undefined || outOf <= 0 ? [] : [(total / outOf) * 100];

const byTerm = (loaded: LoadedTerm[]) =>
  loaded.map((entry) => ({
    name: entry.term.name,
    percentages: entry.results.rows.map((row) => row.term.percentage),
  }));

/** One term: every subject counted that term (at TVET, those with tests). */
export function termResultsAnalysis(input: {
  results: ClassResults;
  tvet: boolean;
  /** The level's pass lines at a TVET school; null elsewhere. */
  passLines: PassLines | null;
  loaded: LoadedTerm[];
  subjectWord: string;
}): MarksAnalysis {
  const { results, tvet, passLines, loaded } = input;
  const counted = tvet ? results.subjects.filter((subject) => subject.assessed) : results.subjects;

  return classAnalysis({
    subjectWord: input.subjectWord,
    subjects: counted.map((subject) => ({
      name: subject.name,
      passLine: sheetPassLine(tvet ? "TVET" : "CAT_EXAM", subject.kind, passLines),
      percents: results.rows.flatMap((row) => percentOf(row.results[subject.id]?.total, subject.maxMarks)),
    })),
    percentages: results.rows.map((row) => row.term.percentage),
    terms: byTerm(loaded),
    period: "term",
  });
}

/** A TVET level's year: each module's annual %, complete ones only. */
export function yearResultsAnalysis(input: {
  classYear: ClassYear;
  loaded: LoadedTerm[];
  subjectWord: string;
}): MarksAnalysis {
  const { classYear, loaded } = input;

  return classAnalysis({
    subjectWord: input.subjectWord,
    subjects: classYear.modules
      .filter((module) => module.assessed)
      .map((module) => ({
        name: module.name,
        passLine: module.passLine,
        percents: classYear.rows.flatMap((row) => {
          const cell = row.cells[module.id];
          return cell && cell.year.percent !== null && !cell.year.provisional ? [cell.year.percent] : [];
        }),
      })),
    percentages: classYear.rows.map((row) => row.year.percentage),
    terms: byTerm(loaded),
    period: "year",
  });
}
