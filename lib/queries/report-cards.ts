import "server-only";

import { prisma } from "@/lib/db";
import { pointsFromDeductions } from "@/lib/discipline";
import type { Gender } from "@/lib/generated/prisma/enums";
import { COUNTED_RECORDS, listExpelledFromClass } from "@/lib/queries/discipline";
import {
  getClassResults,
  termRoster,
  type ClassResults,
  type MarksClass,
  type MarksTerm,
  type RosterStudent,
} from "@/lib/queries/marks";
import { getTermNotes, getYearNotes } from "@/lib/queries/report-notes";
import { buildReportCards, type CardNotes, type ReportCard, type TermResults } from "@/lib/report-cards";

/**
 * Reads for report cards (Studies, 2026-11-04). Each term's results come from
 * `getClassResults`, the Results page's own reading, so the cards match it.
 * Every query is filtered on the school the caller was authorised for.
 */

export type ReportCardStudent = {
  id: string;
  name: string;
  studentNumber: string;
  gender: Gender | null;
};

export type ClassReportCards = {
  cards: { student: ReportCardStudent; card: ReportCard; notes: CardNotes }[];
};

/**
 * Who was in the class at any time in the given terms: everyone on any term's
 * roster, once, by name. A year card goes to each of them — except a student
 * expelled from the class (2026-11-28), who did not finish its year; their
 * term cards from before the expulsion stay.
 */
export async function yearRoster(
  schoolId: string,
  classId: string,
  terms: MarksTerm[],
): Promise<RosterStudent[]> {
  const [rosters, expelled] = await Promise.all([
    Promise.all(terms.map((term) => termRoster(schoolId, classId, term))),
    listExpelledFromClass(schoolId, classId),
  ]);
  const left = new Set(expelled.map((student) => student.id));
  const everyone = new Map<string, RosterStudent>();
  for (const roster of rosters) {
    for (const student of roster) if (!left.has(student.id)) everyone.set(student.id, student);
  }
  return [...everyone.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Each student's conduct score for a term: 40 less what was deducted that
 * term, floored at zero, exactly as Discipline scores it.
 */
export async function conductScores(schoolId: string, termId: string, studentIds: string[]) {
  const grouped = await prisma.disciplineRecord.groupBy({
    by: ["studentId"],
    where: { schoolId, termId, studentId: { in: studentIds }, ...COUNTED_RECORDS },
    _sum: { pointsDeducted: true },
  });
  const deducted = new Map(grouped.map((row) => [row.studentId, row._sum.pointsDeducted ?? 0]));

  return new Map(
    studentIds.map((id) => [id, pointsFromDeductions(deducted.get(id) ?? 0).current] as const),
  );
}

/**
 * One term's class results as `buildReportCards` takes them. Shared by the
 * report cards and the year's marksheet (2026-12-15), so the two agree.
 */
export function termResultsOf(
  term: { id: string; name: string },
  results: ClassResults,
  conduct: ReadonlyMap<string, number> | null,
): TermResults {
  return {
    term: { id: term.id, name: term.name },
    subjects: results.subjects.map((subject) => ({
      id: subject.id,
      name: subject.name,
      maxMarks: subject.maxMarks,
      catPercent: subject.catPercent,
    })),
    rows: results.rows.map((row) => ({
      studentId: row.student.id,
      results: row.results,
      term: row.term,
      position: row.position,
    })),
    conduct,
  };
}

/**
 * Report cards for a class: one term's (`terms` holds the year's terms up to
 * and including that term, in order) or the year's (`terms` holds every term of the class's year, in
 * order).
 *
 * Who gets a card: everyone on the card's term's roster (the last of `terms`),
 * or for the year everyone on any term's roster, by name; `onlyStudentId`
 * narrows that to one student, and the result is then empty when they were
 * not in the class then.
 *
 * Conduct is shown when `withConduct` (the school uses Discipline), and only
 * for terms that have begun.
 */
export async function getClassReportCards(options: {
  schoolId: string;
  physicalClass: MarksClass;
  kind: "term" | "annual";
  terms: MarksTerm[];
  withConduct: boolean;
  onlyStudentId?: string;
  now?: Date;
}): Promise<ClassReportCards> {
  const { schoolId, physicalClass, kind, terms, withConduct } = options;
  const now = options.now ?? new Date();

  const perTerm = await Promise.all(
    terms.map(async (term) => {
      const roster = await termRoster(schoolId, physicalClass.id, term);
      const [results, conduct] = await Promise.all([
        getClassResults(schoolId, physicalClass, term.id, roster),
        withConduct && term.startDate <= now && roster.length > 0
          ? conductScores(schoolId, term.id, roster.map((student) => student.id))
          : Promise.resolve(null),
      ]);
      return { term, roster, results, conduct };
    }),
  );

  // A term's cards go to that term's roster; the year's to everyone on any of
  // the rosters. By name either way.
  const recipients = kind === "term" ? perTerm.slice(-1) : perTerm;
  const everyone = new Map<string, RosterStudent>();
  for (const { roster } of recipients) {
    for (const student of roster) everyone.set(student.id, student);
  }
  const ordered = [...everyone.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .filter((student) => !options.onlyStudentId || student.id === options.onlyStudentId);

  if (ordered.length === 0) {
    return { cards: [] };
  }

  const termResults: TermResults[] = perTerm.map(({ term, results, conduct }) => termResultsOf(term, results, conduct));

  const cards = buildReportCards({
    kind,
    terms: termResults,
    students: ordered.map((student) => student.id),
    showConduct: withConduct,
  });

  const [details, termNotes, yearNotes] = await Promise.all([
    prisma.student.findMany({
      where: { schoolId, id: { in: ordered.map((student) => student.id) } },
      select: { id: true, name: true, studentNumber: true, gender: true },
    }),
    getTermNotes(schoolId, physicalClass.id, terms.map((term) => term.id)),
    kind === "annual" ? getYearNotes(schoolId, physicalClass.id) : Promise.resolve(null),
  ]);
  const byId = new Map(details.map((student) => [student.id, student]));

  const notesFor = (studentId: string): CardNotes => ({
    terms: terms.map((term) => {
      const note = termNotes.get(term.id)?.get(studentId);
      return {
        classTeacherRemark: note?.classTeacherRemark ?? null,
        headTeacherComment: note?.headTeacherComment ?? null,
      };
    }),
    year: yearNotes
      ? {
          decision: yearNotes.get(studentId)?.decision ?? null,
          deliberation: yearNotes.get(studentId)?.deliberation ?? null,
          headTeacherComment: yearNotes.get(studentId)?.headTeacherComment ?? null,
        }
      : null,
  });

  return {
    cards: cards.flatMap((card) => {
      const student = byId.get(card.studentId);
      return student ? [{ student, card, notes: notesFor(card.studentId) }] : [];
    }),
  };
}
