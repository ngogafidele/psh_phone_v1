import "server-only";

import { prisma } from "@/lib/db";
import type { ModuleKind } from "@/lib/generated/prisma/enums";
import {
  DEFAULT_PASS_LINES,
  hasNoMarks,
  moduleDecision,
  moduleTerm,
  needsReassessment,
  passLineFor,
  positions,
  tvetModuleYear,
  tvetYearResult,
  type ModuleYear,
  type PassLines,
  type StudentTermResult,
} from "@/lib/marks";
import {
  getClassResults,
  termRoster,
  type ClassResults,
  type MarksClass,
  type MarksTerm,
  type RosterStudent,
} from "@/lib/queries/marks";
import { conductScores, yearRoster } from "@/lib/queries/report-cards";
import { getTermNotes, getYearNotes } from "@/lib/queries/report-notes";
import type { CardNotes } from "@/lib/report-cards";
import { buildTvetReports, type TvetReport } from "@/lib/tvet-report";

/**
 * Reads for a TVET level's year (Studies, 2026-12-09): the school's pass
 * lines, each learner's annual mark in each module, re-assessments, and the
 * C / NYC decisions. Every figure is worked out from the marks by
 * lib/marks.ts; only re-assessments and pass lines are stored.
 */

export type PassLinesView = {
  lines: PassLines;
  /** Where they come from: this year's own row, an earlier year's, or RTB's defaults. */
  source: "year" | "earlier" | "default";
  updatedBy: string | null;
  updatedAt: Date | null;
};

/**
 * The pass lines a year uses: its own, else the latest earlier year's (a new
 * year starts from last year's), else the defaults. Only the current year's
 * are ever changed, so an earlier year's never move.
 */
export async function getPassLines(schoolId: string, academicYearId: string): Promise<PassLinesView> {
  const year = await prisma.academicYear.findFirst({
    where: { id: academicYearId, schoolId },
    select: { startDate: true },
  });

  const row = year
    ? await prisma.tvetPassLine.findFirst({
        where: { schoolId, academicYear: { startDate: { lte: year.startDate } } },
        orderBy: { academicYear: { startDate: "desc" } },
        select: {
          academicYearId: true,
          complementaryPercent: true,
          generalPercent: true,
          specificPercent: true,
          updatedAt: true,
          updatedBy: { select: { name: true } },
        },
      })
    : null;

  if (!row) {
    return { lines: DEFAULT_PASS_LINES, source: "default", updatedBy: null, updatedAt: null };
  }

  return {
    lines: { complementary: row.complementaryPercent, general: row.generalPercent, specific: row.specificPercent },
    source: row.academicYearId === academicYearId ? "year" : "earlier",
    updatedBy: row.academicYearId === academicYearId ? row.updatedBy.name : null,
    updatedAt: row.academicYearId === academicYearId ? row.updatedAt : null,
  };
}

export type YearModule = {
  id: string;
  name: string;
  code: string | null;
  kind: ModuleKind | null;
  /** The weight of its latest assessed term's sheet, else its own. */
  weight: number;
  passLine: number;
  /** Assessed in at least one term of the year. */
  assessed: boolean;
};

export type YearCell = {
  year: ModuleYear;
  reassessment: number | null;
  /** The annual % is below the pass line, so a re-assessment may be entered. */
  mayReassess: boolean;
  decision: "C" | "NYC" | null;
};

export type ClassYear = {
  passLines: PassLinesView;
  modules: YearModule[];
  rows: {
    student: RosterStudent;
    /** By module id; absent for a module never assessed. */
    cells: Record<string, YearCell>;
    year: StudentTermResult;
    position: number | null;
    /** Modules Not Yet Competent. */
    notYetCompetent: number;
  }[];
};

/**
 * A TVET level's year so far: everyone who was in it (not expelled), each
 * module's annual average and %, re-assessment and decision, the year's
 * total and percentage, and positions. `terms` are the year's terms in order.
 */
/** One term of a level: its roster and its results, as the Results page reads them. */
export type LoadedTerm = {
  term: MarksTerm;
  roster: RosterStudent[];
  onRoster: Set<string>;
  results: ClassResults;
};

/** Each of `terms`' roster and results, in order. */
export function loadTerms(schoolId: string, physicalClass: MarksClass, terms: MarksTerm[]): Promise<LoadedTerm[]> {
  return Promise.all(
    terms.map(async (term) => {
      const roster = await termRoster(schoolId, physicalClass.id, term);
      return {
        term,
        roster,
        onRoster: new Set(roster.map((student) => student.id)),
        results: await getClassResults(schoolId, physicalClass, term.id, roster),
      };
    }),
  );
}

export async function getClassYear(
  schoolId: string,
  physicalClass: MarksClass,
  terms: MarksTerm[],
  /** The terms already read (`loadTerms`), to save reading them again. */
  loaded?: LoadedTerm[],
): Promise<ClassYear> {
  const [perTerm, roster, passLines, stored] = await Promise.all([
    loaded ?? loadTerms(schoolId, physicalClass, terms),
    yearRoster(schoolId, physicalClass.id, terms),
    getPassLines(schoolId, physicalClass.academicYearId),
    prisma.moduleReassessment.findMany({
      where: { schoolId, classId: physicalClass.id },
      select: { subjectId: true, studentId: true, percent: true },
    }),
  ]);

  const reassessments = new Map(stored.map((row) => [`${row.subjectId}:${row.studentId}`, row.percent]));

  // Every module that appears in any term, in the last term's order first.
  const modules = new Map<string, YearModule>();
  for (const { results } of [...perTerm].reverse()) {
    for (const subject of results.subjects) {
      const known = modules.get(subject.id);
      if (!known) {
        modules.set(subject.id, {
          id: subject.id,
          name: subject.name,
          code: subject.code,
          kind: subject.kind,
          weight: subject.maxMarks,
          passLine: passLineFor(subject.kind, passLines.lines),
          assessed: subject.assessed,
        });
      } else if (subject.assessed) {
        known.assessed = true;
      }
    }
  }
  // The weight of the latest term the module was assessed in.
  for (const { results } of perTerm) {
    for (const subject of results.subjects) {
      if (subject.assessed) modules.get(subject.id)!.weight = subject.maxMarks;
    }
  }
  const moduleList = [...modules.values()].sort((a, b) => a.name.localeCompare(b.name));

  const rows = roster.map((student) => {
    const cells: Record<string, YearCell> = {};

    for (const entry of moduleList) {
      if (!entry.assessed) continue;
      const year = tvetModuleYear(
        entry.weight,
        perTerm.map(({ onRoster, results }) => {
          const column = results.subjects.find((subject) => subject.id === entry.id);
          // A term the learner was not in the level, or has no mark in this
          // module, does not count for them.
          const row = results.rows.find((candidate) => candidate.student.id === student.id);
          const result = row?.results[entry.id] ?? null;
          const assessed = Boolean(column?.assessed) && onRoster.has(student.id) && !hasNoMarks(result);
          return moduleTerm(assessed, result);
        }),
      );
      const mayReassess = needsReassessment(year.percent, entry.passLine);
      const reassessment = mayReassess ? (reassessments.get(`${entry.id}:${student.id}`) ?? null) : null;
      cells[entry.id] = {
        year,
        reassessment,
        mayReassess,
        decision: moduleDecision(year.percent, reassessment, entry.passLine),
      };
    }

    const year = tvetYearResult(
      moduleList.filter((entry) => cells[entry.id]).map((entry) => ({ weight: entry.weight, year: cells[entry.id].year })),
    );

    return {
      student,
      cells,
      year,
      notYetCompetent: Object.values(cells).filter((cell) => cell.decision === "NYC").length,
    };
  });

  const placed = positions(rows.map((row) => ({ key: row.student.id, percentage: row.year.percentage })));

  return {
    passLines,
    modules: moduleList,
    rows: rows.map((row) => ({ ...row, position: placed.get(row.student.id) ?? null })),
  };
}

export type TvetReports = {
  /** The level's trade and its sector, for the qualification; null without a trade. */
  trade: { name: string; sector: string } | null;
  reports: { student: RosterStudent; report: TvetReport; notes: CardNotes }[];
};

/**
 * Learners' assessment reports for a TVET level (stage 3, 2026-12-09): one
 * term's (`terms` holds the year's terms up to and including it) or the
 * year's (`terms` holds every term). As the General Education cards: a term's
 * reports go to that term's roster, the year's to everyone in the level that
 * year who was not expelled from it, by name; `onlyStudentId` narrows to one
 * learner, giving none when they were not in the level then. Behaviour is
 * printed when `withConduct`, for terms that have begun.
 */
export async function getTvetReports(options: {
  schoolId: string;
  physicalClass: MarksClass;
  kind: "term" | "annual";
  terms: MarksTerm[];
  withConduct: boolean;
  onlyStudentId?: string;
  now?: Date;
}): Promise<TvetReports> {
  const { schoolId, physicalClass, kind, terms, withConduct } = options;
  const now = options.now ?? new Date();

  const loaded = await loadTerms(schoolId, physicalClass, terms);
  const [conduct, year, trade] = await Promise.all([
    Promise.all(
      loaded.map(({ term, roster }) =>
        withConduct && term.startDate <= now && roster.length > 0
          ? conductScores(schoolId, term.id, roster.map((student) => student.id))
          : Promise.resolve(null),
      ),
    ),
    // The year so far, over the report's terms: a term's report shows the
    // annual figures as they stand after it (2026-12-09).
    getClassYear(schoolId, physicalClass, terms, loaded),
    physicalClass.tradeId
      ? prisma.trade.findFirst({
          where: { id: physicalClass.tradeId, schoolId },
          select: { name: true, sector: true },
        })
      : Promise.resolve(null),
  ]);
  const passLines = year.passLines.lines;

  const recipients = kind === "annual" ? year.rows.map((row) => row.student) : (loaded.at(-1)?.roster ?? []);
  const students = [...recipients]
    .sort((a, b) => a.name.localeCompare(b.name))
    .filter((student) => !options.onlyStudentId || student.id === options.onlyStudentId);

  if (students.length === 0) return { trade, reports: [] };

  const reports = buildTvetReports({
    kind,
    terms: loaded.map(({ term, roster, results }, index) => ({
      term: { id: term.id, name: term.name },
      subjects: results.subjects,
      rows: results.rows.map((row) => ({
        studentId: row.student.id,
        results: row.results,
        term: row.term,
        position: row.position,
      })),
      size: roster.length,
      conduct: conduct[index],
    })),
    year: {
      modules: year.modules,
      rows: year.rows.map((row) => ({
        studentId: row.student.id,
        cells: row.cells,
        year: row.year,
        position: row.position,
        notYetCompetent: row.notYetCompetent,
      })),
      size: year.rows.length,
    },
    passLines,
    studentIds: students.map((student) => student.id),
  });

  const [termNotes, yearNotes] = await Promise.all([
    getTermNotes(schoolId, physicalClass.id, terms.map((term) => term.id)),
    kind === "annual" ? getYearNotes(schoolId, physicalClass.id) : Promise.resolve(null),
  ]);

  return {
    trade,
    reports: students.map((student, index) => ({
      student,
      report: reports[index],
      notes: {
        terms: terms.map((term) => {
          const note = termNotes.get(term.id)?.get(student.id);
          return {
            classTeacherRemark: note?.classTeacherRemark ?? null,
            headTeacherComment: note?.headTeacherComment ?? null,
          };
        }),
        year: yearNotes
          ? {
              decision: yearNotes.get(student.id)?.decision ?? null,
              deliberation: yearNotes.get(student.id)?.deliberation ?? null,
              headTeacherComment: yearNotes.get(student.id)?.headTeacherComment ?? null,
            }
          : null,
      },
    })),
  };
}
