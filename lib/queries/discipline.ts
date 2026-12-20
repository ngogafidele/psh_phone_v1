import "server-only";

import { cache } from "react";

import { prisma } from "@/lib/db";
import { StudentStatus, type ViolationCategory } from "@/lib/generated/prisma/enums";
import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";
import {
  averageOfPoints,
  byPointsAscending,
  decisionStanding,
  isBelowRedLine,
  type DecisionStanding,
  pointsFromDeductions,
  summariseClassDeduction,
  type ClassDeductionSummary,
  type StudentPoints,
} from "@/lib/discipline";
import { getAcademicContext } from "@/lib/queries/academic";

/**
 * Discipline arithmetic, in one place.
 *
 * The 40-point rule is never duplicated in a page or a component: a term score
 * is always `STARTING_POINTS - sum(pointsDeducted for that student and term)`,
 * derived from the records rather than kept as a running total that could drift
 * out of step with the history it claims to summarise.
 *
 * Every function takes `schoolId` and filters on it. Callers are expected to
 * have cleared `requireSchoolAccess` first.
 */

export type { StudentPoints };

/**
 * The records that count: not deleted, and about a student who is not
 * deleted. Every read of discipline records spreads this, so a deleted record
 * gives its points back everywhere at once.
 */
export const COUNTED_RECORDS = {
  deletedAt: null,
  student: { deletedAt: null },
} as const;

export type DisciplineSettings = {
  /** The term score a student must not go under; null when the school has none. */
  redLine: number | null;
  changedAt: Date | null;
  changedBy: string | null;
};

/**
 * The school's discipline settings (2026-11-28). No row is the default: no
 * red line. Request-cached, as several parts of one page ask.
 */
export const getDisciplineSettings = cache(
  async (schoolId: string): Promise<DisciplineSettings> => {
    const row = await prisma.disciplineSetting.findUnique({
      where: { schoolId },
      select: { redLine: true, changedAt: true, changedBy: { select: { name: true } } },
    });

    return {
      redLine: row?.redLine ?? null,
      changedAt: row?.changedAt ?? null,
      changedBy: row?.changedBy.name ?? null,
    };
  },
);

/**
 * The points at which each student's latest standing decision of a term was
 * taken (2026-11-28): what `decisionStanding` compares the current score
 * with. Students with no decision that term are absent from the map.
 */
export async function latestDecisionPoints(
  schoolId: string,
  termId: string,
  studentIds: string[],
): Promise<Map<string, number>> {
  if (studentIds.length === 0) {
    return new Map();
  }

  const rows = await prisma.disciplineDecision.findMany({
    where: { schoolId, termId, studentId: { in: studentIds }, deletedAt: null },
    orderBy: [{ studentId: "asc" }, { decidedAt: "desc" }],
    distinct: ["studentId"],
    select: { studentId: true, pointsAtDecision: true },
  });

  return new Map(rows.map((row) => [row.studentId, row.pointsAtDecision]));
}

/** A violation this term that came with a decision nobody has taken yet. */
export type OpenProposal = {
  recordId: string;
  violationName: string;
  occurredAt: Date;
  decisionTypeId: string;
  decisionName: string;
};

/**
 * Each student's open proposals in a term (2026-11-28): records still
 * counting whose violation came with a decision (snapshotted on the record)
 * and that no standing decision answers. Oldest first. Students with none
 * are absent from the map; with no `studentIds`, the whole school.
 */
export async function openProposals(
  schoolId: string,
  termId: string,
  studentIds?: string[],
): Promise<Map<string, OpenProposal[]>> {
  if (studentIds && studentIds.length === 0) {
    return new Map();
  }

  const records = await prisma.disciplineRecord.findMany({
    where: {
      schoolId,
      termId,
      ...COUNTED_RECORDS,
      ...(studentIds ? { studentId: { in: studentIds } } : {}),
      proposedDecisionTypeId: { not: null },
      decisions: { none: { deletedAt: null } },
    },
    orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      studentId: true,
      occurredAt: true,
      violation: { select: { name: true } },
      proposedDecisionType: { select: { id: true, name: true } },
    },
  });

  const byStudent = new Map<string, OpenProposal[]>();

  for (const record of records) {
    if (!record.proposedDecisionType) continue;
    const list = byStudent.get(record.studentId) ?? [];
    list.push({
      recordId: record.id,
      violationName: record.violation.name,
      occurredAt: record.occurredAt,
      decisionTypeId: record.proposedDecisionType.id,
      decisionName: record.proposedDecisionType.name,
    });
    byStudent.set(record.studentId, list);
  }

  return byStudent;
}

/** §13: `getStudentDisciplinePoints(studentId, termId)`. */
export async function getStudentDisciplinePoints(
  schoolId: string,
  studentId: string,
  termId: string,
): Promise<StudentPoints> {
  const aggregate = await prisma.disciplineRecord.aggregate({
    where: { schoolId, studentId, termId, ...COUNTED_RECORDS },
    _sum: { pointsDeducted: true },
  });

  return pointsFromDeductions(aggregate._sum.pointsDeducted ?? 0);
}

export type StudentWithPoints = {
  id: string;
  studentNumber: string;
  name: string;
  status: StudentStatus;
  points: StudentPoints;
  violationCount: number;
};

/**
 * Every student in a class with their score for the term, lowest first.
 *
 * Built from the enrolment list outward, so a student with a clean record still
 * appears — on a full 40. Starting from the discipline records instead would
 * silently drop everyone who has never been in trouble.
 *
 * Two queries regardless of class size: the roster, then one grouped
 * aggregation over their records.
 */
export async function getClassDisciplineRoster(
  schoolId: string,
  classId: string,
  termId: string,
): Promise<StudentWithPoints[]> {
  const enrolments = await prisma.studentClassEnrollment.findMany({
    where: { schoolId, classId, isActive: true, student: { deletedAt: null } },
    select: {
      student: {
        select: {
          id: true,
          studentNumber: true,
          name: true,
          status: true,
        },
      },
    },
  });

  const students = enrolments.map((entry) => entry.student);

  if (students.length === 0) {
    return [];
  }

  const grouped = await prisma.disciplineRecord.groupBy({
    by: ["studentId"],
    where: {
      schoolId,
      termId,
      studentId: { in: students.map((student) => student.id) },
      ...COUNTED_RECORDS,
    },
    _sum: { pointsDeducted: true },
    _count: { _all: true },
  });

  const byStudent = new Map(
    grouped.map((row) => [
      row.studentId,
      { deducted: row._sum.pointsDeducted ?? 0, count: row._count._all },
    ]),
  );

  return students
    .map((student) => {
      const tally = byStudent.get(student.id) ?? { deducted: 0, count: 0 };

      return {
        ...student,
        points: pointsFromDeductions(tally.deducted),
        violationCount: tally.count,
      };
    })
    .sort(byPointsAscending);
}

/** §13: `getClassAverageDisciplinePoints(classId, termId)`. */
export function averagePoints(students: StudentWithPoints[]): number | null {
  return averageOfPoints(students.map((student) => student.points.current));
}

export type DisciplineClassSummary = {
  id: string;
  name: string;
  level: string;
  studentCount: number;
  averagePoints: number | null;
  studentsWithDeductions: number;
  /** Students under the red line this term; 0 when the school has none. */
  belowRedLine: number;
  /** Of those, the ones still waiting for a decision. */
  needsDecision: number;
};

/** A student under the school's red line this term (2026-11-28). */
export type BelowRedLineStudent = {
  id: string;
  name: string;
  studentNumber: string;
  className: string;
  current: number;
  standing: Exclude<DecisionStanding, "clear">;
  /** Under the red line this term (a student may need a decision without). */
  below: boolean;
  /** Violations this term whose proposed decision is still open. */
  proposals: OpenProposal[];
};

export type DisciplineDashboard = {
  termId: string | null;
  termName: string | null;
  totalStudents: number;
  averagePoints: number | null;
  totalViolations: number;
  studentsWithDeductions: number;
  classes: DisciplineClassSummary[];
  /** Null when the school has no red line. */
  redLine: number | null;
  /**
   * Students below the red line or with an open proposal, those needing a
   * decision first, then lowest points first.
   */
  belowRedLine: BelowRedLineStudent[];
};

/**
 * Why a student is on the dashboard's list (2026-11-28): under the red line,
 * and each violation of the term whose decision is still open.
 */
export function decisionReasons(student: BelowRedLineStudent): string[] {
  return [
    ...(student.below ? ["Below the red line"] : []),
    ...student.proposals.map((proposal) => `${proposal.violationName}: ${proposal.decisionName}`),
  ];
}

/**
 * Everything the discipline dashboard shows, for one term.
 *
 * The per-class averages are computed from one roster query and one grouped
 * aggregation across the whole school, rather than a query per class.
 */
export async function getDisciplineDashboard(
  schoolId: string,
): Promise<DisciplineDashboard> {
  const [{ academicYear, term }, { redLine }] = await Promise.all([
    getAcademicContext(schoolId),
    getDisciplineSettings(schoolId),
  ]);

  const classes = await prisma.physicalClass.findMany({
    where: {
      schoolId,
      ...(academicYear ? { academicYearId: academicYear.id } : {}),
    },
    orderBy: [{ level: "asc" }, { name: "asc" }],
    select: { id: true, name: true, level: true },
  });

  if (!term) {
    return {
      termId: null,
      termName: null,
      totalStudents: 0,
      averagePoints: null,
      totalViolations: 0,
      studentsWithDeductions: 0,
      classes: classes.map((entry) => ({
        ...entry,
        studentCount: 0,
        averagePoints: null,
        studentsWithDeductions: 0,
        belowRedLine: 0,
        needsDecision: 0,
      })),
      redLine,
      belowRedLine: [],
    };
  }

  const [enrolments, grouped, totalViolations] = await Promise.all([
    prisma.studentClassEnrollment.findMany({
      where: {
        schoolId,
        isActive: true,
        classId: { in: classes.map((c) => c.id) },
        student: { deletedAt: null },
      },
      select: {
        classId: true,
        studentId: true,
        student: { select: { name: true, studentNumber: true } },
      },
    }),
    prisma.disciplineRecord.groupBy({
      by: ["studentId"],
      where: { schoolId, termId: term.id, ...COUNTED_RECORDS },
      _sum: { pointsDeducted: true },
    }),
    prisma.disciplineRecord.count({
      where: { schoolId, termId: term.id, ...COUNTED_RECORDS },
    }),
  ]);

  const deductionByStudent = new Map(
    grouped.map((row) => [row.studentId, row._sum.pointsDeducted ?? 0]),
  );

  const pointsFor = (studentId: string) =>
    Math.max(
      DISCIPLINE_STARTING_POINTS - (deductionByStudent.get(studentId) ?? 0),
      0,
    );

  // Where each student stands (2026-11-28): against their latest decision
  // this term when below the line, and with any violation's decision open.
  const [decided, proposals] = await Promise.all([
    latestDecisionPoints(
      schoolId,
      term.id,
      enrolments
        .filter((row) => isBelowRedLine(pointsFor(row.studentId), redLine))
        .map((row) => row.studentId),
    ),
    openProposals(schoolId, term.id),
  ]);
  const standingOf = (studentId: string) =>
    decisionStanding(
      pointsFor(studentId),
      redLine,
      decided.get(studentId) ?? null,
      proposals.get(studentId)?.length ?? 0,
    );

  const summaries = classes.map((entry) => {
    const roster = enrolments.filter((row) => row.classId === entry.id);

    const total = roster.reduce((sum, row) => sum + pointsFor(row.studentId), 0);
    const withDeductions = roster.filter((row) =>
      Boolean(deductionByStudent.get(row.studentId)),
    ).length;
    const below = roster.filter((row) => standingOf(row.studentId) !== "clear").length;
    const needs = roster.filter(
      (row) => standingOf(row.studentId) === "needs-decision",
    ).length;

    return {
      ...entry,
      studentCount: roster.length,
      averagePoints:
        roster.length === 0
          ? null
          : Math.round((total / roster.length) * 10) / 10,
      studentsWithDeductions: withDeductions,
      belowRedLine: below,
      needsDecision: needs,
    };
  });

  const classNames = new Map(classes.map((entry) => [entry.id, entry.name]));
  // Those waiting for a decision first, then lowest points first.
  const belowRedLine = enrolments
    .flatMap((row) => {
      const standing = standingOf(row.studentId);

      return standing === "clear"
        ? []
        : [
            {
              id: row.studentId,
              name: row.student.name,
              studentNumber: row.student.studentNumber,
              className: classNames.get(row.classId) ?? "",
              current: pointsFor(row.studentId),
              standing,
              below: isBelowRedLine(pointsFor(row.studentId), redLine),
              proposals: proposals.get(row.studentId) ?? [],
            },
          ];
    })
    .sort(
      (a, b) =>
        Number(b.standing === "needs-decision") - Number(a.standing === "needs-decision") ||
        a.current - b.current ||
        a.name.localeCompare(b.name),
    );

  const allStudents = enrolments.map((row) => row.studentId);
  const schoolTotal = allStudents.reduce(
    (sum, studentId) => sum + pointsFor(studentId),
    0,
  );

  return {
    termId: term.id,
    termName: term.name,
    totalStudents: allStudents.length,
    averagePoints:
      allStudents.length === 0
        ? null
        : Math.round((schoolTotal / allStudents.length) * 10) / 10,
    totalViolations,
    studentsWithDeductions: allStudents.filter((studentId) =>
      Boolean(deductionByStudent.get(studentId)),
    ).length,
    classes: summaries,
    redLine,
    belowRedLine,
  };
}

/**
 * A student's discipline profile for one term: their score, their current
 * class, and the complete history behind the number.
 */
export async function getStudentDisciplineProfile(
  schoolId: string,
  studentId: string,
  termId: string,
) {
  const student = await prisma.student.findFirst({
    where: { id: studentId, schoolId, deletedAt: null },
    include: {
      enrollments: {
        where: { isActive: true },
        select: { class: { select: { id: true, name: true, level: true } } },
        take: 1,
      },
    },
  });

  if (!student) {
    return null;
  }

  const records = await prisma.disciplineRecord.findMany({
    where: { schoolId, studentId, termId, ...COUNTED_RECORDS },
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
    include: {
      violation: {
        select: { id: true, name: true, category: true, defaultDeduction: true, isActive: true },
      },
      recordedBy: { select: { id: true, name: true } },
      // The decision it proposed, and any decision taken for it (2026-11-28).
      proposedDecisionType: { select: { id: true, name: true } },
      decisions: {
        where: { deletedAt: null },
        orderBy: { decidedAt: "desc" },
        select: { id: true, decisionType: { select: { name: true } } },
      },
      // Oldest first, as the history reads (2026-10-27).
      edits: {
        orderBy: { editedAt: "asc" },
        select: {
          id: true,
          editedAt: true,
          editedBy: { select: { name: true } },
          violationBefore: { select: { name: true } },
          violationAfter: { select: { name: true } },
          occurredAtBefore: true,
          occurredAtAfter: true,
          pointsBefore: true,
          pointsAfter: true,
          notesBefore: true,
          notesAfter: true,
        },
      },
      // Newest first: a record can carry several attempts, and what the page
      // needs to show is where the last one got to.
      smsMessages: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          status: true,
          toPhone: true,
          sentAt: true,
          deliveredAt: true,
          failureReason: true,
          providerStatus: true,
          providerMessageId: true,
        },
      },
    },
  });

  const deducted = records.reduce(
    (sum, record) => sum + record.pointsDeducted,
    0,
  );

  return {
    student,
    currentClass: student.enrollments[0]?.class ?? null,
    records,
    points: pointsFromDeductions(deducted),
  };
}

/** Per-term totals for one student, so history across terms stays visible. */
export async function getStudentTermHistory(
  schoolId: string,
  studentId: string,
) {
  const { academicYear } = await getAcademicContext(schoolId);

  const terms = await prisma.term.findMany({
    where: {
      schoolId,
      ...(academicYear ? { academicYearId: academicYear.id } : {}),
    },
    orderBy: { sequence: "asc" },
    select: { id: true, name: true, isCurrent: true },
  });

  if (terms.length === 0) {
    return [];
  }

  const grouped = await prisma.disciplineRecord.groupBy({
    by: ["termId"],
    where: { schoolId, studentId, termId: { in: terms.map((t) => t.id) }, ...COUNTED_RECORDS },
    _sum: { pointsDeducted: true },
    _count: { _all: true },
  });

  const byTerm = new Map(
    grouped.map((row) => [
      row.termId,
      { deducted: row._sum.pointsDeducted ?? 0, count: row._count._all },
    ]),
  );

  return terms.map((term) => {
    const tally = byTerm.get(term.id) ?? { deducted: 0, count: 0 };

    return {
      ...term,
      points: pointsFromDeductions(tally.deducted),
      violationCount: tally.count,
    };
  });
}

export type ReportTerm = {
  id: string;
  name: string;
  academicYearName: string;
  isCurrent: boolean;
};

/**
 * The terms a student's discipline report can cover: every term of the school
 * that has begun, plus the current one, newest first. Each carries its year,
 * since every year has a "Term 1".
 */
export async function listReportTerms(
  schoolId: string,
  currentTermId: string,
  now: Date = new Date(),
): Promise<ReportTerm[]> {
  const terms = await prisma.term.findMany({
    where: { schoolId, OR: [{ startDate: { lte: now } }, { id: currentTermId }] },
    orderBy: { startDate: "desc" },
    select: {
      id: true,
      name: true,
      academicYear: { select: { name: true } },
    },
  });

  return terms.map((term) => ({
    id: term.id,
    name: term.name,
    academicYearName: term.academicYear.name,
    isCurrent: term.id === currentTermId,
  }));
}

/** One of the school's terms, with its year; null for another school's. */
export async function findSchoolTerm(schoolId: string, termId: string) {
  return prisma.term.findFirst({
    where: { id: termId, schoolId },
    include: { academicYear: { select: { name: true } } },
  });
}

/**
 * The class a student was in during a term's academic year: the enrolment
 * still active, else the latest one that year. Null when they had none, so a
 * report for an earlier year names the class of that year, not today's.
 */
export async function findClassInYear(
  schoolId: string,
  studentId: string,
  academicYearId: string,
) {
  const enrolment = await prisma.studentClassEnrollment.findFirst({
    where: { schoolId, studentId, academicYearId },
    orderBy: [{ isActive: "desc" }, { enrolledAt: "desc" }],
    select: { class: { select: { name: true } } },
  });

  return enrolment?.class.name ?? null;
}

/** The school's own decisions, with how often each was taken (2026-11-28). */
export async function listDecisionTypes(schoolId: string) {
  return prisma.disciplineDecisionType.findMany({
    where: { schoolId },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    include: { _count: { select: { decisions: { where: { deletedAt: null } } } } },
  });
}

/** The decisions that can be taken now, for the Take a decision form. */
export async function listActiveDecisionTypes(schoolId: string) {
  return prisma.disciplineDecisionType.findMany({
    where: { schoolId, isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, description: true, expelsStudent: true, needsDates: true },
  });
}

export type StudentDecision = Awaited<ReturnType<typeof listStudentDecisions>>[number];

/**
 * Every decision standing for a student, every term, newest first. A
 * deleted one is left out (it is kept in the table, for the audit trail).
 */
export async function listStudentDecisions(schoolId: string, studentId: string) {
  return prisma.disciplineDecision.findMany({
    where: { schoolId, studentId, deletedAt: null },
    orderBy: { decidedAt: "desc" },
    select: {
      id: true,
      termId: true,
      pointsAtDecision: true,
      redLineAtDecision: true,
      expelledStudent: true,
      startsOn: true,
      endsOn: true,
      notes: true,
      decidedAt: true,
      decisionType: { select: { name: true } },
      term: { select: { name: true, academicYear: { select: { name: true } } } },
      decidedBy: { select: { name: true } },
      // The violation it was taken for, when it answers one (2026-11-28).
      disciplineRecord: { select: { occurredAt: true, violation: { select: { name: true } } } },
      // The latest text to Parent 1 about it, if any (stage 3).
      smsMessages: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { id: true, status: true },
      },
    },
  });
}

export type ExpelledFromClass = {
  id: string;
  name: string;
  studentNumber: string;
  expelledAt: Date;
  decision: string;
};

/**
 * The students expelled from one class (2026-11-28): no longer enrolled in
 * it, so they count nowhere in the class, but its pages still name them.
 *
 * An expulsion ends the enrolment at the very moment the decision is taken
 * (`takeDecision`), so the class is the one whose enrolment ended exactly at
 * a standing expelling decision's `decidedAt` — not an earlier class the
 * student had left. Deleting the decision gives the status back, and with it
 * they drop off this list.
 */
export async function listExpelledFromClass(
  schoolId: string,
  classId: string,
): Promise<ExpelledFromClass[]> {
  const ended = await prisma.studentClassEnrollment.findMany({
    where: {
      schoolId,
      classId,
      isActive: false,
      endedAt: { not: null },
      student: { status: StudentStatus.EXPELLED, deletedAt: null },
    },
    select: {
      endedAt: true,
      student: {
        select: {
          id: true,
          name: true,
          studentNumber: true,
          disciplineDecisions: {
            where: { expelledStudent: true, deletedAt: null },
            select: { decidedAt: true, decisionType: { select: { name: true } } },
          },
        },
      },
    },
  });

  return ended
    .flatMap(({ endedAt, student }) => {
      const expulsion = student.disciplineDecisions.find(
        (decision) => decision.decidedAt.getTime() === endedAt?.getTime(),
      );

      return expulsion
        ? [
            {
              id: student.id,
              name: student.name,
              studentNumber: student.studentNumber,
              expelledAt: expulsion.decidedAt,
              decision: expulsion.decisionType.name,
            },
          ]
        : [];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Violations configured by this school. */
export async function listViolations(schoolId: string) {
  return prisma.violation.findMany({
    where: { schoolId },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    include: {
      _count: { select: { disciplineRecords: true } },
      decisionType: { select: { id: true, name: true } },
    },
  });
}

/** Active violations only, for the record-a-violation form. */
export async function listActiveViolations(schoolId: string) {
  return prisma.violation.findMany({
    where: { schoolId, isActive: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      defaultDeduction: true,
      category: true,
      // The decision it comes with (2026-11-28), named in Record violation.
      decisionType: { select: { name: true } },
    },
  });
}

/** A class, but only if it belongs to this school. */
export async function findDisciplineClass(schoolId: string, classId: string) {
  return prisma.physicalClass.findFirst({
    where: { id: classId, schoolId },
    select: { id: true, name: true, level: true, academicYearId: true },
  });
}

export type ClassDeductionEntry = ClassDeductionSummary & {
  id: string;
  recordedAt: Date;
  recordedBy: string;
  /** The violation every record carries, for the edit form; null once they differ. */
  violation: {
    id: string;
    name: string;
    defaultDeduction: number;
    category: ViolationCategory;
    isActive: boolean;
  } | null;
};

/**
 * The violations recorded for a whole class in one term that still stand,
 * newest first (2026-11-12). Read from the records each one made: a record
 * deleted since is not counted, and one that has lost them all is not listed.
 */
export async function listClassDeductions(
  schoolId: string,
  classId: string,
  termId: string,
): Promise<ClassDeductionEntry[]> {
  const standing = { termId, ...COUNTED_RECORDS };

  const deductions = await prisma.disciplineClassDeduction.findMany({
    where: { schoolId, classId, records: { some: standing } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      createdAt: true,
      recordedBy: { select: { name: true } },
      records: {
        where: standing,
        select: {
          pointsDeducted: true,
          occurredAt: true,
          notes: true,
          violation: {
            select: {
              id: true,
              name: true,
              defaultDeduction: true,
              category: true,
              isActive: true,
            },
          },
        },
      },
    },
  });

  return deductions.map((deduction) => ({
    id: deduction.id,
    recordedAt: deduction.createdAt,
    recordedBy: deduction.recordedBy.name,
    violation: deduction.records.every(
      (record) => record.violation.id === deduction.records[0]?.violation.id,
    )
      ? (deduction.records[0]?.violation ?? null)
      : null,
    ...summariseClassDeduction(
      deduction.records.map((record) => ({
        violationName: record.violation.name,
        occurredAt: record.occurredAt,
        pointsDeducted: record.pointsDeducted,
        notes: record.notes,
      })),
    ),
  }));
}
