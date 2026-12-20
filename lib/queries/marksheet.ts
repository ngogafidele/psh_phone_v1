import "server-only";

import {
  cellKey,
  marksheetParts,
  marksheetValue,
  yearParts,
  type Marksheet,
  type MarksheetCell,
  type MarksheetGroup,
  type MarksheetPartKey,
  type MarksheetRow,
} from "@/lib/marksheet";
import { getClassResults, isTvetClass, termRoster, type MarksClass, type MarksTerm } from "@/lib/queries/marks";
import { termResultsOf, yearRoster } from "@/lib/queries/report-cards";
import { getClassYear, loadTerms } from "@/lib/queries/tvet";
import { buildReportCards } from "@/lib/report-cards";

/**
 * A class's marksheet (2026-12-15), as the page shows it and the downloads
 * print it: one model, so the three agree. Worked out from the marks on every
 * read; nothing is stored. The caller has authorised the school and found the
 * class in it (`findMarksClass`).
 *
 * - A term: each subject's CAT, exam and total (a TVET module's formative,
 *   integrated and comprehensive parts and its mark), then the term total, %
 *   and position, from `getClassResults` as the Results page. A TVET term
 *   counts only the modules with tests.
 * - The year: each subject's total in every term and the year's figure.
 *   General Education uses the annual report card's own arithmetic
 *   (`buildReportCards`); a TVET level `getClassYear`, as Results' year view,
 *   with each module's annual average and decision.
 */
export async function getMarksheet(
  schoolId: string,
  physicalClass: MarksClass,
  period: { kind: "term"; term: MarksTerm } | { kind: "year"; terms: MarksTerm[] },
): Promise<Marksheet> {
  const tvet = isTvetClass(physicalClass);

  if (period.kind === "term") return termSheet(schoolId, physicalClass, period.term, tvet);
  return tvet
    ? tvetYearSheet(schoolId, physicalClass, period.terms)
    : yearSheet(schoolId, physicalClass, period.terms);
}

/** Placed students first by position; everyone else after them, in roster order. */
function byPosition<T extends { position: number | null }>(rows: T[]) {
  return [...rows].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity));
}

/**
 * A subject's heading: its code, else its name; the full name as its title. A
 * TVET module's is its name, written vertically (2026-12-17).
 */
function heading(subject: { code: string | null; name: string }, tvet: boolean) {
  return {
    label: tvet ? subject.name : (subject.code ?? subject.name),
    title: subject.code ? `${subject.code} ${subject.name}` : subject.name,
    code: subject.code,
    turned: tvet,
  };
}

async function termSheet(
  schoolId: string,
  physicalClass: MarksClass,
  term: MarksTerm,
  tvet: boolean,
): Promise<Marksheet> {
  const roster = await termRoster(schoolId, physicalClass.id, term);
  const results = await getClassResults(schoolId, physicalClass, term.id, roster);

  const shown = tvet ? results.subjects.filter((subject) => subject.assessed) : results.subjects;
  const groups: MarksheetGroup[] = shown.map((subject) => ({
    id: subject.id,
    ...heading(subject, tvet),
    columns: marksheetParts(subject).map((part) => ({ ...part, emphasis: part.key === "TOTAL" })),
  }));

  const rows = byPosition(results.rows).map((row): MarksheetRow => {
    const cells: Record<string, MarksheetCell> = {};
    for (const group of groups) {
      const result = row.results[group.id];
      for (const column of group.columns) {
        const value = marksheetValue(result, column.key as MarksheetPartKey);
        // Why a total is empty, in words a touch screen can show.
        cells[cellKey(group, column)] =
          value === null && column.key === "TOTAL" && result && result.missing > 0
            ? { text: `${result.missing} missing`, tone: "muted" }
            : value;
      }
    }
    return {
      id: row.student.id,
      name: row.student.name,
      studentNumber: row.student.studentNumber,
      position: row.position,
      total: row.term.total,
      percentage: row.term.percentage,
      cells,
    };
  });

  return {
    notes: tvet
      ? {
          marksOnly: "Each module's mark for the term, out of its weight.",
          detailed:
            "FA is formative, IA integrated and CA comprehensive assessment, each scaled to the module's weight; the mark is their average.",
        }
      : {
          marksOnly: "Each subject's total for the term, out of its maximum.",
          detailed: "Each CAT and exam part is scaled to its share of the subject's maximum; the total adds them.",
        },
    students: roster.length,
    subjects: results.subjects.length,
    groups,
    totalOutOf: shown.reduce((sum, subject) => sum + subject.maxMarks, 0),
    rows,
  };
}

async function yearSheet(schoolId: string, physicalClass: MarksClass, terms: MarksTerm[]): Promise<Marksheet> {
  const [loaded, roster] = await Promise.all([
    loadTerms(schoolId, physicalClass, terms),
    yearRoster(schoolId, physicalClass.id, terms),
  ]);
  const termResults = loaded.map(({ term, results }) => termResultsOf(term, results, null));
  const cards = buildReportCards({
    kind: "annual",
    terms: termResults,
    students: roster.map((student) => student.id),
    showConduct: false,
  });

  // Codes, which the cards do not carry.
  const codes = new Map(
    loaded.flatMap(({ results }) => results.subjects.map((subject) => [subject.id, subject.code] as const)),
  );
  const subjects = cards[0]?.subjects ?? [];
  const groups: MarksheetGroup[] = subjects.map((subject) => ({
    id: subject.id,
    ...heading({ code: codes.get(subject.id) ?? null, name: subject.name }, false),
    columns: yearParts(
      termResults.map((entry) => ({
        id: entry.term.id,
        name: entry.term.name,
        outOf: entry.subjects.find((candidate) => candidate.id === subject.id)?.maxMarks ?? null,
      })),
      { label: "Year", title: "The year's total", outOf: subject.annual?.max ?? 0 },
    ).map((part) => ({ ...part, emphasis: part.key === "YEAR" })),
  }));

  const byId = new Map(roster.map((student) => [student.id, student]));
  const rows = byPosition(
    cards.map((card): MarksheetRow => {
      const student = byId.get(card.studentId)!;
      const cells: Record<string, MarksheetCell> = {};
      for (const subject of card.subjects) {
        termResults.forEach((entry, index) => {
          cells[`${subject.id}:term:${entry.term.id}`] = subject.terms[index]?.total ?? null;
        });
        cells[`${subject.id}:YEAR`] = subject.annual?.total ?? null;
      }
      return {
        id: student.id,
        name: student.name,
        studentNumber: student.studentNumber,
        position: card.annual?.position ?? null,
        total: card.annual?.total ?? null,
        percentage: card.annual?.percentage ?? null,
        cells,
      };
    }),
  );

  return {
    notes: {
      marksOnly:
        "Each subject's year total: its terms added up, as on the annual report card. The year's total and position come once every term is complete.",
      detailed:
        "Each subject's total in every term, and the year's: the terms added up, as on the annual report card. The year's total and position come once every term is complete.",
    },
    students: roster.length,
    subjects: subjects.length,
    groups,
    totalOutOf: cards[0]?.annual?.possible ?? 0,
    rows,
  };
}

async function tvetYearSheet(schoolId: string, physicalClass: MarksClass, terms: MarksTerm[]): Promise<Marksheet> {
  const loaded = await loadTerms(schoolId, physicalClass, terms);
  const classYear = await getClassYear(schoolId, physicalClass, terms, loaded);
  const assessed = classYear.modules.filter((entry) => entry.assessed);

  const columnOf = (index: number, moduleId: string) =>
    loaded[index].results.subjects.find((subject) => subject.id === moduleId);

  const groups: MarksheetGroup[] = assessed.map((entry) => ({
    id: entry.id,
    ...heading(entry, true),
    columns: yearParts(
      loaded.map(({ term }, index) => {
        const column = columnOf(index, entry.id);
        return { id: term.id, name: term.name, outOf: column?.assessed ? column.maxMarks : null };
      }),
      { label: "Annual", title: "Annual average", outOf: entry.weight },
      [{ key: "DECISION", label: "C/NYC", title: "Competent (C) or Not Yet Competent (NYC)", outOf: null }],
    ).map((part) => ({ ...part, emphasis: part.key === "YEAR" })),
  }));

  const rows = byPosition(
    classYear.rows.map((row): MarksheetRow => {
      const cells: Record<string, MarksheetCell> = {};
      for (const entry of assessed) {
        loaded.forEach(({ term, onRoster, results }, index) => {
          const column = columnOf(index, entry.id);
          const termRow = results.rows.find((candidate) => candidate.student.id === row.student.id);
          cells[`${entry.id}:term:${term.id}`] =
            column?.assessed && onRoster.has(row.student.id) ? (termRow?.results[entry.id]?.total ?? null) : null;
        });
        const cell = row.cells[entry.id];
        cells[`${entry.id}:YEAR`] = cell?.year.average ?? null;
        cells[`${entry.id}:DECISION`] =
          cell?.decision === "NYC" ? { text: "NYC", tone: "danger" } : (cell?.decision ?? null);
      }
      return {
        id: row.student.id,
        name: row.student.name,
        studentNumber: row.student.studentNumber,
        position: row.position,
        total: row.year.total,
        percentage: row.year.percentage,
        cells,
      };
    }),
  );

  return {
    notes: {
      marksOnly:
        "Each module's annual average and its decision (C or NYC, after any re-assessment), as on Results' year view; figures change as terms are marked.",
      detailed:
        "Each module's mark in every term, its annual average and its decision (C or NYC, after any re-assessment), as on Results' year view; figures change as terms are marked.",
    },
    students: classYear.rows.length,
    subjects: classYear.modules.length,
    groups,
    // The level's modules, not one learner's: a module a learner has no mark
    // in is left out of their own possible (hasNoMarks).
    totalOutOf: classYear.modules.filter((entry) => entry.assessed).reduce((sum, entry) => sum + entry.weight, 0),
    rows,
  };
}
