import "server-only";

import { cache } from "react";

import type { SchoolAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { SchoolRole } from "@/lib/generated/prisma/enums";
import { TVET_LEVELS } from "@/lib/academic-levels";
import type { ModuleKind } from "@/lib/generated/prisma/enums";
import {
  DEFAULT_CAT_PERCENT,
  hasNoMarks,
  positions,
  sheetGap,
  subjectResult,
  termResult,
  tvetTermResult,
  type AssessmentKindName,
  type SchemeName,
  type SheetTest,
  type StudentTermResult,
  type SubjectResult,
} from "@/lib/marks";
import { classModulesWhere, classTeachersWhere, modulesTaughtBy, teacherForTrade } from "@/lib/modules";
import { listExpelledFromClass } from "@/lib/queries/discipline";
import { canManageStudies, findOwnStaffMember } from "@/lib/queries/staff";
import { canTeachSubjects } from "@/lib/staff";

/**
 * Reads for marks (Studies, 2026-10-26). Every function takes the school the
 * caller was authorised for and filters on it; a class, subject, term or
 * sheet of another school is simply not found.
 */

export type MarksClass = {
  id: string;
  name: string;
  level: string;
  /** A TVET level's trade (2026-12-09); it decides which modules it takes. */
  tradeId: string | null;
  tradeName: string | null;
  academicYearId: string;
  academicYearName: string;
};

/** One of the school's classes, with its year. Null for another school's. */
export const findMarksClass = cache(
  async (schoolId: string, classId: string): Promise<MarksClass | null> => {
    const found = await prisma.physicalClass.findFirst({
      where: { id: classId, schoolId },
      select: {
        id: true,
        name: true,
        level: true,
        tradeId: true,
        trade: { select: { name: true } },
        academicYearId: true,
        academicYear: { select: { name: true } },
      },
    });

    return found
      ? {
          id: found.id,
          name: found.name,
          level: found.level,
          tradeId: found.tradeId,
          tradeName: found.trade?.name ?? null,
          academicYearId: found.academicYearId,
          academicYearName: found.academicYear.name,
        }
      : null;
  },
);

/**
 * A TVET level (2026-12-09): its term counts only the modules assessed that
 * term, out of their weights, and new sheets are TVET-marked.
 */
export function isTvetClass(physicalClass: { level: string }) {
  return TVET_LEVELS.includes(physicalClass.level);
}

/** The scheme a new sheet for this class gets when its first test is added. */
export function newSheetScheme(physicalClass: { level: string }): SchemeName {
  return isTvetClass(physicalClass) ? "TVET" : "CAT_EXAM";
}

export type MarksTerm = {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  isCurrent: boolean;
};

/** The terms of a class's academic year, in order. */
export async function listClassTerms(schoolId: string, academicYearId: string): Promise<MarksTerm[]> {
  return prisma.term.findMany({
    where: { schoolId, academicYearId },
    orderBy: { sequence: "asc" },
    select: { id: true, name: true, startDate: true, endDate: true, isCurrent: true },
  });
}

/**
 * The term a page shows: the one asked for if it is the class's, else the
 * school's current term if it is, else the latest that has begun, else the
 * first. Null only when the year has no terms.
 */
export function chooseTerm(
  terms: MarksTerm[],
  requestedId: string | undefined,
  now: Date = new Date(),
): MarksTerm | null {
  return (
    terms.find((term) => term.id === requestedId) ??
    terms.find((term) => term.isCurrent) ??
    [...terms].reverse().find((term) => term.startDate <= now) ??
    terms[0] ??
    null
  );
}

export type RosterStudent = { id: string; name: string; studentNumber: string };

/**
 * Who was in the class during the term: enrolled by its end and not ended
 * before its start. A student who moved classes mid-term is on both rosters;
 * deleted students are left out. By name.
 *
 * A student expelled from the class (2026-11-28) is left out of the term they
 * were expelled in and any later one, so they count in no marks sheet,
 * result or report card from then on; the terms before keep them. The
 * class's pages list them apart (`listExpelledFromClass`).
 */
export async function termRoster(
  schoolId: string,
  classId: string,
  term: { startDate: Date; endDate: Date },
): Promise<RosterStudent[]> {
  const rows = await prisma.studentClassEnrollment.findMany({
    where: {
      schoolId,
      classId,
      enrolledAt: { lte: term.endDate },
      OR: [{ endedAt: null }, { endedAt: { gte: term.startDate } }],
      student: { deletedAt: null },
    },
    select: { student: { select: { id: true, name: true, studentNumber: true } } },
    orderBy: { student: { name: "asc" } },
  });

  const expelled = new Set(
    (await listExpelledFromClass(schoolId, classId))
      .filter((student) => student.expelledAt <= term.endDate)
      .map((student) => student.id),
  );
  const seen = new Set<string>();
  return rows
    .map((row) => row.student)
    .filter((student) => !expelled.has(student.id))
    .filter((student) => (seen.has(student.id) ? false : (seen.add(student.id), true)));
}

/**
 * Whose marks this user may enter in this class: every subject for
 * administrators, monitors and the DOS (`canManageStudies`); for other staff,
 * the subjects they teach there this year, as the subject's teacher on its
 * level or through a teaching post for the class, while still teaching.
 */
export async function marksAccess(
  access: SchoolAccess,
  physicalClass: MarksClass,
): Promise<{ all: boolean; subjectIds: Set<string> }> {
  if (await canManageStudies(access)) {
    return { all: true, subjectIds: new Set() };
  }

  if (access.role !== SchoolRole.STAFF) {
    return { all: false, subjectIds: new Set() };
  }

  const own = await findOwnStaffMember(access.school.id, access.user.id);
  if (!own || !canTeachSubjects(own)) {
    return { all: false, subjectIds: new Set() };
  }

  const [levelTeachers, asPost] = await Promise.all([
    // Everyone's, not only theirs: a trade's own teacher takes the module's
    // place there, so the module's other teacher has no access to that trade.
    prisma.subjectTeacher.findMany({
      where: {
        schoolId: access.school.id,
        academicYearId: physicalClass.academicYearId,
        isActive: true,
        staffMember: { deletedAt: null },
        subject: classModulesWhere(access.school.id, physicalClass),
        ...classTeachersWhere(physicalClass),
      },
      select: { subjectId: true, tradeId: true, staffMemberId: true },
    }),
    prisma.staffAssignment.findMany({
      where: {
        schoolId: access.school.id,
        staffMemberId: own.id,
        classId: physicalClass.id,
        academicYearId: physicalClass.academicYearId,
        isActive: true,
        subjectId: { not: null },
      },
      select: { subjectId: true },
    }),
  ]);

  return {
    all: false,
    subjectIds: new Set([
      ...modulesTaughtBy(levelTeachers, physicalClass.tradeId, own.id),
      ...asPost.map((row) => row.subjectId).filter((id): id is string => id !== null),
    ]),
  };
}

export function mayEnter(permission: { all: boolean; subjectIds: Set<string> }, subjectId: string) {
  return permission.all || permission.subjectIds.has(subjectId);
}

/**
 * The class's subjects (`classModulesWhere`: its level's, and at TVET its
 * trade's) that count this term: offered, or already marked.
 */
function classSubjectsWhere(schoolId: string, physicalClass: MarksClass, termId: string) {
  return {
    ...classModulesWhere(schoolId, physicalClass),
    OR: [{ isActive: true }, { markSheets: { some: { classId: physicalClass.id, termId } } }],
  };
}

export type SubjectProgress = {
  id: string;
  name: string;
  code: string | null;
  maxMarks: number;
  isActive: boolean;
  teacher: string | null;
  /** Null until the sheet's first test is added. */
  sheet: {
    maxMarks: number;
    scheme: SchemeName;
    /** Every test on the sheet, of any kind. */
    tests: number;
    /** Each test's kind, for `testsSummary`. */
    testKinds: AssessmentKindName[];
    /** Marks entered for students on the roster. */
    entered: number;
    /** Tests x students on the roster. */
    expected: number;
    gap: string | null;
  } | null;
};

/**
 * Where a subject's marking stands this term, in words: what the class's
 * marks page shows, and its download.
 */
export function subjectProgress(subject: SubjectProgress): {
  label: string;
  state: "not-started" | "gap" | "complete" | "in-progress";
} {
  const sheet = subject.sheet;

  if (!sheet || sheet.tests === 0) {
    return { label: "Not started", state: "not-started" };
  }
  if (sheet.gap) {
    return { label: sheet.gap, state: "gap" };
  }
  if (sheet.expected > 0 && sheet.entered >= sheet.expected) {
    return { label: "Complete", state: "complete" };
  }
  return { label: "In progress", state: "in-progress" };
}

/** The class's subjects this term, each with how far its marking has got. */
export async function listSubjectProgress(
  schoolId: string,
  physicalClass: MarksClass,
  termId: string,
  rosterIds: string[],
): Promise<SubjectProgress[]> {
  const subjects = await prisma.subject.findMany({
    where: classSubjectsWhere(schoolId, physicalClass, termId),
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      code: true,
      maxMarks: true,
      isActive: true,
      teachers: {
        where: {
          isActive: true,
          academicYearId: physicalClass.academicYearId,
          staffMember: { deletedAt: null },
          ...classTeachersWhere(physicalClass),
        },
        select: { tradeId: true, staffMember: { select: { name: true } } },
      },
      markSheets: {
        where: { classId: physicalClass.id, termId },
        select: {
          maxMarks: true,
          catPercent: true,
          scheme: true,
          assessments: {
            select: {
              id: true,
              kind: true,
              maxScore: true,
              _count: { select: { marks: { where: { studentId: { in: rosterIds } } } } },
            },
          },
        },
      },
    },
  });

  return subjects.map((subject) => {
    const sheet = subject.markSheets[0];
    const tests = sheet?.assessments ?? [];

    return {
      id: subject.id,
      name: subject.name,
      code: subject.code,
      maxMarks: subject.maxMarks,
      isActive: subject.isActive,
      teacher: teacherForTrade(subject.teachers, physicalClass.tradeId)?.staffMember.name ?? null,
      sheet: sheet
        ? {
            maxMarks: sheet.maxMarks,
            scheme: sheet.scheme,
            tests: tests.length,
            testKinds: tests.map((test) => test.kind),
            entered: tests.reduce((sum, test) => sum + test._count.marks, 0),
            expected: tests.length * rosterIds.length,
            gap: sheetGap(sheet, tests),
          }
        : null,
    };
  });
}

export type SheetAssessment = SheetTest & { title: string; markCount: number };

export type MarkSheetView = {
  subject: {
    id: string;
    name: string;
    code: string | null;
    maxMarks: number;
    isActive: boolean;
    /** A TVET module's kind: it decides whether integrated assessment applies. */
    kind: "COMPLEMENTARY" | "GENERAL" | "SPECIFIC" | null;
  };
  /** Null until the first test is added. */
  sheet: {
    id: string;
    maxMarks: number;
    catPercent: number;
    scheme: SchemeName;
    tests: SheetAssessment[];
    /** "assessmentId:studentId" -> score. */
    scores: Record<string, number>;
  } | null;
};

/**
 * One subject's sheet for the class and term. Null when the subject is not
 * this school's, or not at the class's level.
 */
export async function getMarkSheet(
  schoolId: string,
  physicalClass: MarksClass,
  subjectId: string,
  termId: string,
): Promise<MarkSheetView | null> {
  const subject = await prisma.subject.findFirst({
    where: { id: subjectId, ...classModulesWhere(schoolId, physicalClass) },
    select: { id: true, name: true, code: true, maxMarks: true, isActive: true, kind: true },
  });

  if (!subject) {
    return null;
  }

  const sheet = await prisma.markSheet.findUnique({
    where: {
      classId_subjectId_termId: { classId: physicalClass.id, subjectId: subject.id, termId },
    },
    select: {
      id: true,
      schoolId: true,
      maxMarks: true,
      catPercent: true,
      scheme: true,
      assessments: {
        // By kind in the enum's order (CATs, the exam; or Formative,
        // Integrated, Comprehensive), each in the order given.
        orderBy: [{ kind: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          kind: true,
          title: true,
          maxScore: true,
          marks: { select: { studentId: true, score: true } },
        },
      },
    },
  });

  if (!sheet || sheet.schoolId !== schoolId) {
    return { subject, sheet: null };
  }

  const scores: Record<string, number> = {};
  for (const test of sheet.assessments) {
    for (const mark of test.marks) {
      scores[`${test.id}:${mark.studentId}`] = mark.score;
    }
  }

  return {
    subject,
    sheet: {
      id: sheet.id,
      maxMarks: sheet.maxMarks,
      catPercent: sheet.catPercent,
      scheme: sheet.scheme,
      tests: sheet.assessments.map((test) => ({
        id: test.id,
        kind: test.kind,
        title: test.title,
        maxScore: test.maxScore,
        markCount: test.marks.length,
      })),
      scores,
    },
  };
}

export type ClassResults = {
  subjects: {
    id: string;
    name: string;
    code: string | null;
    maxMarks: number;
    /** The sheet's CAT share, or the default for a subject with no sheet yet. */
    catPercent: number;
    gap: string | null;
    /** The sheet's scheme; a subject with no sheet yet takes the class's. */
    scheme: SchemeName;
    /** Its sheet has a test this term. A TVET term counts only these. */
    assessed: boolean;
    /** A TVET module's kind, for its pass line; null elsewhere. */
    kind: ModuleKind | null;
    /** The kinds of test its sheet has this term (a report prints N/A for the rest). */
    kinds: AssessmentKindName[];
  }[];
  rows: {
    student: RosterStudent;
    /** By subject id. */
    results: Record<string, SubjectResult | null>;
    term: StudentTermResult;
    position: number | null;
  }[];
};

/**
 * Every student's result in every subject of the class this term, their term
 * total and percentage, and their position. All derived from the marks.
 */
export async function getClassResults(
  schoolId: string,
  physicalClass: MarksClass,
  termId: string,
  roster: RosterStudent[],
): Promise<ClassResults> {
  const rosterIds = roster.map((student) => student.id);
  const tvet = isTvetClass(physicalClass);

  const subjects = await prisma.subject.findMany({
    where: classSubjectsWhere(schoolId, physicalClass, termId),
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      code: true,
      maxMarks: true,
      kind: true,
      markSheets: {
        where: { classId: physicalClass.id, termId },
        select: {
          maxMarks: true,
          catPercent: true,
          scheme: true,
          assessments: {
            select: {
              id: true,
              kind: true,
              maxScore: true,
              marks: {
                where: { studentId: { in: rosterIds } },
                select: { studentId: true, score: true },
              },
            },
          },
        },
      },
    },
  });

  const columns = subjects.map((subject) => {
    const sheet = subject.markSheets[0] ?? null;
    const weights = sheet ?? {
      maxMarks: subject.maxMarks,
      catPercent: DEFAULT_CAT_PERCENT,
      scheme: newSheetScheme(physicalClass),
    };
    const tests = sheet?.assessments ?? [];

    const scoresByStudent = new Map<string, Map<string, number>>();
    for (const test of tests) {
      for (const mark of test.marks) {
        const scores = scoresByStudent.get(mark.studentId) ?? new Map<string, number>();
        scores.set(test.id, mark.score);
        scoresByStudent.set(mark.studentId, scores);
      }
    }

    return {
      subject: {
        id: subject.id,
        name: subject.name,
        code: subject.code,
        maxMarks: weights.maxMarks,
        catPercent: weights.catPercent,
        gap: sheet ? sheetGap(weights, tests) : "No tests yet",
        scheme: weights.scheme,
        assessed: tests.length > 0,
        kind: subject.kind,
        kinds: [...new Set(tests.map((test) => test.kind))],
      },
      resultFor: (studentId: string): SubjectResult | null =>
        sheet ? subjectResult(weights, tests, scoresByStudent.get(studentId) ?? new Map()) : null,
    };
  });

  const rows = roster.map((student) => {
    const results: Record<string, SubjectResult | null> = {};
    for (const column of columns) {
      results[column.subject.id] = column.resultFor(student.id);
    }

    // A TVET term counts only the modules assessed that term, less any the
    // learner has no mark in at all; General Education counts every subject,
    // a subject with no marks leaving the term incomplete, as before.
    const term = tvet
      ? tvetTermResult(
          columns.map((column) => ({
            weight: column.subject.maxMarks,
            assessed: column.subject.assessed && !hasNoMarks(results[column.subject.id]),
            total: results[column.subject.id]?.total ?? null,
          })),
        )
      : termResult(
          columns.map((column) => ({
            maxMarks: column.subject.maxMarks,
            total: results[column.subject.id]?.total ?? null,
          })),
        );

    return { student, results, term };
  });

  const placed = positions(rows.map((row) => ({ key: row.student.id, percentage: row.term.percentage })));

  return {
    subjects: columns.map((column) => column.subject),
    rows: rows.map((row) => ({ ...row, position: placed.get(row.student.id) ?? null })),
  };
}
