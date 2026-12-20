import {
  NURSERY_LEVELS,
  PRIMARY_LEVELS,
  type SchoolLevels,
  SECONDARY_LEVELS,
  sectionsOf,
  TVET_LEVELS,
} from "@/lib/academic-levels";
import type { TableSheet } from "@/lib/excel/workbook";
import { SECTION_LABELS } from "@/lib/format";
import { SchoolCategory, SchoolSection } from "@/lib/generated/prisma/enums";
import {
  subjectResult,
  type SheetWeights,
  sheetShares,
  shownAnnualPercent,
  testsSummary,
  TVET_KIND_LABEL,
  TVET_KINDS,
} from "@/lib/marks";
import { MODULE_KIND_LABEL, teacherLines } from "@/lib/modules";
import {
  type ClassResults,
  type MarksClass,
  type MarksTerm,
  type MarkSheetView,
  type RosterStudent,
  type SubjectProgress,
  subjectProgress,
} from "@/lib/queries/marks";
import type { LevelSubject, TradeRow } from "@/lib/queries/studies";
import type { ClassYear, PassLinesView } from "@/lib/queries/tvet";
import { wordingFor, type Wording } from "@/lib/wording";

/**
 * Studies as tables (2026-10-27), one per page: the levels, a level's
 * subjects, a class's marking progress, a mark sheet and a class's results.
 * Every figure is the derived one the page shows — totals, percentages and
 * positions come from the marks through `lib/marks.ts`, never from a stored
 * value — so the files and the screen cannot disagree.
 *
 * Each builder takes the school's `Wording` (a TVET school's levels and
 * modules); left out, it is General Education's.
 */

const GENERAL_WORDING = wordingFor({ category: SchoolCategory.GENERAL_EDUCATION });

/** A class's level, with a TVET level's trade after it. */
function levelAndTrade(physicalClass: MarksClass) {
  return physicalClass.tradeName ? `${physicalClass.level} · ${physicalClass.tradeName}` : physicalClass.level;
}

export type LevelRow = { section: string; level: string; subjects: number };

const SECTION_LEVELS: Record<SchoolSection, string[]> = {
  [SchoolSection.NURSERY]: NURSERY_LEVELS,
  [SchoolSection.PRIMARY]: PRIMARY_LEVELS,
  [SchoolSection.SECONDARY]: SECONDARY_LEVELS,
};

/** The levels grouped as the Studies page groups them, each with its count. */
export function levelRows(
  school: SchoolLevels,
  summaries: { level: string; subjects: number }[],
): LevelRow[] {
  const groups =
    school.category === SchoolCategory.TVET
      ? [{ label: "TVET", levels: TVET_LEVELS }]
      : sectionsOf(school).map((section) => ({
          label: SECTION_LABELS[section],
          levels: SECTION_LEVELS[section],
        }));

  return groups.flatMap((group) =>
    group.levels.map((level) => ({
      section: group.label,
      level,
      subjects: summaries.find((entry) => entry.level === level)?.subjects ?? 0,
    })),
  );
}

/** The levels the school teaches, by section, each with its active subjects. */
export function studiesLevelsTable(
  levels: LevelRow[],
  wording: Wording = GENERAL_WORDING,
): TableSheet<LevelRow> {
  const w = wording;

  return {
    name: w.Levels,
    title: w.Levels,
    meta: [`The ${w.levels} this school teaches, with the ${w.subjects} offered in each.`],
    columns: [
      { header: "Section", width: 14, value: (l) => l.section },
      { header: w.Level, width: 14, value: (l) => l.level },
      { header: w.Subjects, width: 10, value: (l) => l.subjects, format: "integer" },
    ],
    rows: levels,
  };
}

/** One level's subjects, offered first, as the level's page lists them. */
export function levelSubjectsTable(
  level: string,
  subjects: LevelSubject[],
  options: { academicYearName: string | null; wording?: Wording },
): TableSheet<LevelSubject> {
  const w = options.wording ?? GENERAL_WORDING;
  const offered = subjects.filter((subject) => subject.isActive).length;

  return {
    name: level,
    title: `${level} ${w.Subjects}`,
    meta: [
      `${offered} ${offered === 1 ? w.subject : w.subjects} offered${options.academicYearName ? ` · teachers for ${options.academicYearName}` : ""}`,
    ],
    // A TVET level's modules carry their kind, trade and credits, and are
    // listed by kind as the page groups them (listLevelSubjects' order).
    columns: [
      { header: w.Subject, width: 28, value: (s) => s.name },
      { header: "Code", width: 10, value: (s) => s.code, format: "text" },
      ...(w.isTvet
        ? ([
            { header: "Kind", width: 14, value: (s) => (s.kind ? MODULE_KIND_LABEL[s.kind] : null) },
            { header: "Trade", width: 24, value: (s) => s.trade?.name ?? "Every trade" },
            { header: "Credits", width: 9, value: (s) => s.credits, format: "integer" },
          ] satisfies TableSheet<LevelSubject>["columns"])
        : []),
      { header: w.isTvet ? "Weight" : "Max marks", width: 11, value: (s) => s.maxMarks, format: "integer" },
      { header: "Teacher", width: 24, value: (s) => teacherLines(s).join("; ") || null },
      { header: "Teaching posts", width: 15, value: (s) => s.activeAssignments, format: "integer" },
      { header: "Status", width: 13, value: (s) => (s.isActive ? "Offered" : "Switched off") },
    ],
    rows: subjects,
    footnote: subjects.length === 0 ? `No ${w.subjects} in ${level} yet.` : null,
  };
}

/** A class's subjects for a term and how far each one's marking has got. */
export function classMarksTable(
  physicalClass: MarksClass,
  term: MarksTerm,
  subjects: SubjectProgress[],
  students: number,
  wording: Wording = GENERAL_WORDING,
): TableSheet<SubjectProgress> {
  const w = wording;

  return {
    name: "Marks",
    title: `${physicalClass.name} Marks`,
    meta: [
      `${levelAndTrade(physicalClass)} · ${physicalClass.academicYearName} · ${term.name} · ${students} ${students === 1 ? "student" : "students"}`,
    ],
    columns: [
      { header: w.Subject, width: 28, value: (s) => (s.isActive ? s.name : `${s.name} (switched off)`) },
      { header: "Teacher", width: 24, value: (s) => s.teacher },
      { header: "Out of", width: 9, value: (s) => s.sheet?.maxMarks ?? s.maxMarks, format: "integer" },
      { header: "Tests", width: 22, value: (s) => (s.sheet ? testsSummary(s.sheet.testKinds) : null) },
      {
        header: "Marks in",
        width: 12,
        value: (s) => (s.sheet && s.sheet.expected > 0 ? `${s.sheet.entered} of ${s.sheet.expected}` : null),
      },
      { header: "Status", width: 22, value: (s) => subjectProgress(s).label },
    ],
    rows: subjects,
    footnote: subjects.length === 0 ? `No ${w.subjects} in ${levelAndTrade(physicalClass)} yet.` : null,
  };
}

/**
 * One subject's mark sheet: every student on the term's roster, a column per
 * test, then the CAT and exam parts and the total, worked out as the grid
 * works them out (`subjectResult`).
 */
export function markSheetTable(
  physicalClass: MarksClass,
  term: MarksTerm,
  view: MarkSheetView,
  roster: RosterStudent[],
  weights: SheetWeights,
  wording: Wording = GENERAL_WORDING,
): TableSheet<RosterStudent> {
  const tests = view.sheet?.tests ?? [];
  const scores = view.sheet?.scores ?? {};
  const shares = sheetShares(weights);

  const resultOf = (student: RosterStudent) =>
    subjectResult(
      weights,
      tests,
      new Map(
        tests
          .filter((test) => `${test.id}:${student.id}` in scores)
          .map((test) => [test.id, scores[`${test.id}:${student.id}`]]),
      ),
    );

  // A TVET sheet (2026-12-09): each kind it has, scaled to the weight, then
  // the term's mark, their average; as the page's grid shows them.
  // These worked-out headers are mirrored in `workedOutHeaders`
  // (lib/excel/marks-import.ts), which skips them when this file is uploaded.
  const tvet = weights.scheme === "TVET";
  const tvetKinds = TVET_KINDS.filter((kind) => tests.some((test) => test.kind === kind));
  const parts: TableSheet<RosterStudent>["columns"] = tvet
    ? [
        ...tvetKinds.map((kind) => ({
          header: `${TVET_KIND_LABEL[kind]} /${weights.maxMarks}`,
          width: 14,
          value: (s: RosterStudent) => resultOf(s).tvet?.[kind] ?? null,
        })),
        { header: `Mark /${weights.maxMarks}`, width: 11, value: (s) => resultOf(s).total },
      ]
    : [
        { header: `CAT /${shares.cat}`, width: 10, value: (s) => resultOf(s).cat },
        { header: `Exam /${shares.exam}`, width: 10, value: (s) => resultOf(s).exam },
        { header: `Total /${weights.maxMarks}`, width: 11, value: (s) => resultOf(s).total },
      ];

  return {
    name: "Mark sheet",
    title: `${view.subject.name} · ${physicalClass.name}`,
    meta: [
      tvet
        ? `${term.name}, ${physicalClass.academicYearName}. Weight ${weights.maxMarks}: each kind of assessment is scaled to it, and the mark is their average.`
        : `${term.name}, ${physicalClass.academicYearName}. Out of ${weights.maxMarks}: CATs ${shares.cat}, exam ${shares.exam}.`,
    ],
    columns: [
      { header: "#", width: 5, value: (_s, i) => i + 1, format: "integer" },
      { header: "Student ID", width: 15, value: (s) => s.studentNumber, format: "text" },
      { header: "Name", width: 26, value: (s) => s.name },
      ...tests.map((test) => ({
        header: `${test.title} /${test.maxScore}`,
        width: 11,
        value: (s: RosterStudent) => scores[`${test.id}:${s.id}`] ?? null,
        format: "integer" as const,
      })),
      ...parts,
    ],
    rows: roster,
    footnote:
      roster.length === 0
        ? `No students in this ${wording.class} this term.`
        : tests.length === 0
          ? "No tests yet."
          : null,
  };
}

type ResultRow = ClassResults["rows"][number];

/**
 * A class's results for a term: placed students by position, then the rest
 * by name, as the results page orders them.
 */
export function classResultsTable(
  physicalClass: MarksClass,
  term: MarksTerm,
  results: ClassResults,
  wording: Wording = GENERAL_WORDING,
  /** A TVET term's modules with no tests, which do not count (as the page lists them). */
  notCounted: string[] = [],
): TableSheet<ResultRow> {
  const w = wording;
  const possible = results.subjects.reduce((sum, subject) => sum + subject.maxMarks, 0);
  const ordered = [...results.rows].sort(
    (a, b) => (a.position ?? Infinity) - (b.position ?? Infinity),
  );
  const placed = ordered.filter((row) => row.position !== null).length;
  const tvet = TVET_LEVELS.includes(physicalClass.level);

  return {
    name: "Results",
    title: `${physicalClass.name} Results`,
    meta: [
      `${levelAndTrade(physicalClass)} · ${physicalClass.academicYearName} · ${term.name}`,
      `${placed} of ${ordered.length} ${ordered.length === 1 ? "student" : "students"} with complete results. A student is placed once every ${w.subject} is complete for them.`,
    ],
    columns: [
      { header: "Pos.", width: 6, value: (r) => r.position, format: "integer" },
      { header: "Student ID", width: 15, value: (r) => r.student.studentNumber, format: "text" },
      { header: "Name", width: 26, value: (r) => r.student.name },
      ...results.subjects.map((subject) => ({
        header: `${subject.code ?? subject.name} /${subject.maxMarks}`,
        // A TVET module's name, written vertically in the PDF (2026-12-17).
        ...(tvet ? { turnedHeader: `${subject.name} /${subject.maxMarks}` } : {}),
        width: 10,
        value: (r: ResultRow) => r.results[subject.id]?.total ?? null,
      })),
      { header: `Total /${possible}`, width: 11, value: (r) => r.term.total },
      { header: "%", width: 8, value: (r) => r.term.percentage },
      { header: "Incomplete", width: 11, value: (r) => (r.term.incomplete > 0 ? r.term.incomplete : null), format: "integer" },
    ],
    rows: ordered,
    footnote:
      ordered.length === 0
        ? `No students in this ${w.class} this term.`
        : notCounted.length > 0
          ? `No tests this term, so not counted: ${notCounted.join(", ")}.`
          : null,
  };
}

type YearRow = ClassYear["rows"][number];

/** RTB's pass lines in one line, as the year's results page states them. */
function passLinesLine(passLines: PassLinesView) {
  const { complementary, general, specific } = passLines.lines;
  return `Pass lines: complementary ${complementary}%, general ${general}%, specific ${specific}%.`;
}

/**
 * A TVET level's year (2026-12-09), as the results page's "The year" shows
 * it: each learner's annual average in every module assessed this year, the
 * year total over those weights, the %, the annual position, and the modules
 * they are Not Yet Competent in (by code). From `getClassYear`.
 */
export function classYearTable(physicalClass: MarksClass, classYear: ClassYear): TableSheet<YearRow> {
  const modules = classYear.modules.filter((module) => module.assessed);
  const possible = modules.reduce((sum, module) => sum + module.weight, 0);
  const ordered = [...classYear.rows].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity));
  const placed = ordered.filter((row) => row.position !== null).length;
  const provisional = ordered.some((row) => modules.some((module) => row.cells[module.id]?.year.provisional));

  return {
    name: "The year",
    title: `${physicalClass.name} Results · the year`,
    meta: [
      `${levelAndTrade(physicalClass)} · ${physicalClass.academicYearName}`,
      `${placed} of ${ordered.length} ${ordered.length === 1 ? "learner" : "learners"} with complete results. Each module's annual average is worked out from the terms it was assessed in.`,
      `${passLinesLine(classYear.passLines)} Below the line a module is Not Yet Competent (NYC) unless its re-assessment reaches it.`,
    ],
    columns: [
      { header: "Pos.", width: 6, value: (r) => r.position, format: "integer" },
      { header: "Student ID", width: 15, value: (r) => r.student.studentNumber, format: "text" },
      { header: "Name", width: 26, value: (r) => r.student.name },
      ...modules.map((module) => ({
        header: `${module.code ?? module.name} /${module.weight}`,
        // The module's name, written vertically in the PDF (2026-12-17).
        turnedHeader: `${module.name} /${module.weight}`,
        width: 10,
        value: (r: YearRow) => r.cells[module.id]?.year.average ?? null,
      })),
      { header: `Total /${possible}`, width: 11, value: (r) => r.year.total },
      { header: "%", width: 8, value: (r) => r.year.percentage },
      {
        header: "NYC in",
        width: 24,
        value: (r) =>
          modules
            .filter((module) => r.cells[module.id]?.decision === "NYC")
            .map((module) => module.code ?? module.name)
            .join(", ") || null,
      },
      { header: "Incomplete", width: 11, value: (r) => (r.year.incomplete > 0 ? r.year.incomplete : null), format: "integer" },
    ],
    rows: ordered,
    footnote:
      ordered.length === 0
        ? "No learners in this level this year."
        : provisional
          ? "A module still missing a term's mark for a learner shows their average so far."
          : null,
  };
}

/**
 * One module's year for a TVET level (2026-12-09), as the module's page shows
 * it under the term's sheet: annual average, %, re-assessment and decision.
 */
export function moduleYearTable(
  physicalClass: MarksClass,
  moduleId: string,
  classYear: ClassYear,
): TableSheet<YearRow> | null {
  const yearModule = classYear.modules.find((module) => module.id === moduleId);
  if (!yearModule?.assessed) return null;

  const rows = classYear.rows.filter((row) => row.cells[moduleId]);
  const cell = (row: YearRow) => row.cells[moduleId];

  return {
    name: "Module year",
    title: `${yearModule.name} · the year`,
    meta: [
      `${physicalClass.name} · ${physicalClass.academicYearName}. Each kind's average over the terms it was given, averaged.`,
      `Pass line ${yearModule.passLine}%: below it, a re-assessment decides Competent (C) or Not Yet Competent (NYC).`,
    ],
    columns: [
      { header: "#", width: 5, value: (_r, i) => i + 1, format: "integer" },
      { header: "Student ID", width: 15, value: (r) => r.student.studentNumber, format: "text" },
      { header: "Name", width: 26, value: (r) => r.student.name },
      { header: `Annual average /${yearModule.weight}`, width: 17, value: (r) => cell(r).year.average },
      // One decimal, as the module's page and the report show it.
      {
        header: "Annual %",
        width: 10,
        value: (r) => (cell(r).year.percent === null ? null : shownAnnualPercent(cell(r).year.percent!)),
      },
      { header: "Re-assessment %", width: 16, value: (r) => cell(r).reassessment, format: "integer" },
      { header: "Decision", width: 10, value: (r) => cell(r).decision },
      { header: "So far", width: 8, value: (r) => (cell(r).year.provisional ? "Yes" : null) },
    ],
    rows,
  };
}

/** A TVET school's trades (2026-12-09), as the Studies page's Trades section lists them. */
export function tradesTable(
  trades: TradeRow[],
  options: { academicYearName: string | null; passLines: PassLinesView | null },
): TableSheet<TradeRow> {
  return {
    name: "Trades",
    title: "Trades",
    meta: [
      "The trades this school teaches, with the levels and modules of each.",
      options.passLines ? passLinesLine(options.passLines) : null,
    ],
    columns: [
      { header: "Trade", width: 30, value: (t) => t.name },
      { header: "Sector", width: 28, value: (t) => t.sector },
      { header: "Code", width: 10, value: (t) => t.code, format: "text" },
      {
        header: options.academicYearName ? `Levels · ${options.academicYearName}` : "Levels",
        width: 14,
        value: (t) => t.classes,
        format: "integer",
      },
      { header: "Modules", width: 10, value: (t) => t.modules, format: "integer" },
      { header: "Status", width: 13, value: (t) => (t.isActive ? "On" : "Switched off") },
    ],
    rows: trades,
    footnote: trades.length === 0 ? "No trades yet." : null,
  };
}
