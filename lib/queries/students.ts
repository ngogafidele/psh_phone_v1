import "server-only";

import { academicYearStartYearFor } from "@/lib/academic-year";
import { prisma } from "@/lib/db";
import type { PhysicalClass, Student } from "@/lib/generated/prisma/client";
import { Gender, StudentStatus } from "@/lib/generated/prisma/enums";
import { getAcademicContext } from "@/lib/queries/academic";
import {
  formatStudentNumber,
  highestIssuedSequence,
  STUDENT_NUMBER_SEQUENCE_WIDTH,
  type StudentNumberStem,
} from "@/lib/student-numbers";

/**
 * Reads for the Students feature.
 *
 * Every function takes `schoolId` and filters on it. Callers are expected to
 * have cleared `requireSchoolAccess` first and to pass the school it returned,
 * never a value straight off the URL.
 */

export type StudentOverview = {
  total: number;
  boys: number;
  girls: number;
  classes: number;
};

/** The four overview figures, computed in the database rather than in the page. */
export async function getStudentOverview(
  schoolId: string,
): Promise<StudentOverview> {
  const { academicYear } = await getAcademicContext(schoolId);

  const [byGender, classes] = await Promise.all([
    prisma.student.groupBy({
      by: ["gender"],
      where: { schoolId, status: StudentStatus.ACTIVE, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.physicalClass.count({
      where: {
        schoolId,
        ...(academicYear ? { academicYearId: academicYear.id } : {}),
      },
    }),
  ]);

  const countFor = (gender: Gender) =>
    byGender.find((row) => row.gender === gender)?._count._all ?? 0;

  const boys = countFor(Gender.MALE);
  const girls = countFor(Gender.FEMALE);
  // Every active student, including those with no gender on record (an
  // import need not carry one): they count in neither boys nor girls.
  const total = byGender.reduce((sum, row) => sum + row._count._all, 0);

  return { total, boys, girls, classes };
}

export type ClassWithCounts = PhysicalClass & {
  studentCount: number;
  boys: number;
  girls: number;
};

/**
 * Classes for the school's current academic year, each with its enrolment
 * counts. Counts come from two grouped queries rather than one per class.
 */
export async function listClassesWithCounts(
  schoolId: string,
): Promise<ClassWithCounts[]> {
  const { academicYear } = await getAcademicContext(schoolId);

  const classes = await prisma.physicalClass.findMany({
    where: {
      schoolId,
      ...(academicYear ? { academicYearId: academicYear.id } : {}),
    },
    orderBy: [{ level: "asc" }, { name: "asc" }],
  });

  if (classes.length === 0) {
    return [];
  }

  const enrolments = await prisma.studentClassEnrollment.findMany({
    where: {
      schoolId,
      isActive: true,
      classId: { in: classes.map((entry) => entry.id) },
      student: { deletedAt: null },
    },
    select: { classId: true, student: { select: { gender: true } } },
  });

  const tally = new Map<string, { students: number; boys: number; girls: number }>();

  for (const enrolment of enrolments) {
    const current = tally.get(enrolment.classId) ?? { students: 0, boys: 0, girls: 0 };

    // Every enrolled student counts; one with no gender on record counts as
    // neither a boy nor a girl.
    current.students += 1;
    if (enrolment.student.gender === Gender.MALE) {
      current.boys += 1;
    } else if (enrolment.student.gender === Gender.FEMALE) {
      current.girls += 1;
    }

    tally.set(enrolment.classId, current);
  }

  return classes.map((entry) => {
    const counts = tally.get(entry.id) ?? { students: 0, boys: 0, girls: 0 };

    return {
      ...entry,
      boys: counts.boys,
      girls: counts.girls,
      studentCount: counts.students,
    };
  });
}

/** A class, but only if it belongs to this school. */
export async function findClassInSchool(schoolId: string, classId: string) {
  return prisma.physicalClass.findFirst({
    where: { id: classId, schoolId },
    include: { academicYear: true, trade: { select: { id: true, name: true } } },
  });
}

export { formatStudentNumber, STUDENT_NUMBER_SEQUENCE_WIDTH };

/**
 * The prefix and year this school's new student numbers are issued under: the
 * school's own prefix and the start year of its current academic year.
 */
export async function studentNumberStem(
  schoolId: string,
): Promise<StudentNumberStem> {
  const [school, { academicYear }] = await Promise.all([
    prisma.school.findUnique({
      where: { id: schoolId },
      select: { studentNumberPrefix: true },
    }),
    getAcademicContext(schoolId),
  ]);

  return {
    prefix: school?.studentNumberPrefix ?? "STU",
    startYear:
      academicYear?.startDate.getUTCFullYear() ??
      academicYearStartYearFor(new Date()),
  };
}

/**
 * The next student number for this school, e.g. KHA20260027 — one past the
 * highest already issued for its current academic year.
 *
 * This is a suggestion, not a reservation. Two people registering at the same
 * instant can be handed the same number — the (schoolId, studentNumber) unique
 * index is what actually decides, and the caller retries.
 */
export async function nextStudentNumber(schoolId: string): Promise<string> {
  const stem = await studentNumberStem(schoolId);
  const highest = await highestIssuedSequence(prisma, schoolId, stem);

  return formatStudentNumber(stem.prefix, stem.startYear, highest + 1);
}

/** A student, but only if they belong to this school and are not deleted. */
export async function findStudentInSchool(schoolId: string, studentId: string) {
  return prisma.student.findFirst({
    where: { id: studentId, schoolId, deletedAt: null },
  });
}

export type StudentSearchResult = {
  id: string;
  studentNumber: string;
  name: string;
  status: StudentStatus;
  /** Active class for the current academic year, when they have one. */
  className: string | null;
  /** Whether Parent 1's number is on file — not the number itself. */
  hasParent1Phone: boolean;
};

/** Enough rows to recognise the right student, few enough to scan at a glance. */
const SEARCH_LIMIT = 8;

/**
 * Cross-feature student lookup, for finding one student from anywhere in the
 * school rather than filtering a list already on screen.
 *
 * Every whitespace-separated token has to match something — part of the name
 * or the student ID — instead of one OR across the fields. A single OR would make
 * "john doe" return every John *and* every Doe, which is the opposite of what
 * typing a second word is asking for.
 *
 * Inactive, graduated and transferred students are included: looking someone up
 * is most often needed precisely when they are no longer on a current roster.
 * The status comes back with the row so the interface can say so.
 */
export async function searchStudents(
  schoolId: string,
  term: string,
): Promise<StudentSearchResult[]> {
  // Capped so a pasted sentence cannot turn into an unbounded AND chain.
  const tokens = term.trim().split(/\s+/).filter(Boolean).slice(0, 5);

  if (tokens.length === 0) {
    return [];
  }

  const { academicYear } = await getAcademicContext(schoolId);

  const students = await prisma.student.findMany({
    where: {
      schoolId,
      deletedAt: null,
      AND: tokens.map((token) => ({
        OR: [
          { name: { contains: token, mode: "insensitive" as const } },
          { studentNumber: { contains: token, mode: "insensitive" as const } },
        ],
      })),
    },
    orderBy: [{ name: "asc" }],
    take: SEARCH_LIMIT,
    include: {
      enrollments: {
        where: {
          isActive: true,
          ...(academicYear ? { academicYearId: academicYear.id } : {}),
        },
        select: { class: { select: { name: true } } },
        take: 1,
      },
    },
  });

  return students.map((student) => ({
    id: student.id,
    studentNumber: student.studentNumber,
    name: student.name,
    status: student.status,
    className: student.enrollments[0]?.class.name ?? null,
    hasParent1Phone: Boolean(student.parent1Phone?.trim()),
  }));
}

export type ClassRosterQuery = {
  search?: string;
  gender?: Gender;
  status?: StudentStatus;
  sort?: "name" | "studentNumber" | "dateOfBirth";
  direction?: "asc" | "desc";
  page?: number;
  perPage?: number;
};

export type ClassRoster = {
  students: Student[];
  total: number;
  page: number;
  perPage: number;
  pageCount: number;
};

/**
 * Students actively enrolled in one class, with search, filter, sort and
 * pagination applied in the database. The page passes URL search params
 * straight through, so the table state is shareable and survives a reload.
 */
export async function getClassRoster(
  schoolId: string,
  classId: string,
  query: ClassRosterQuery = {},
): Promise<ClassRoster> {
  const perPage = Math.min(Math.max(query.perPage ?? 20, 5), 100);
  const page = Math.max(query.page ?? 1, 1);

  const where = classRosterWhere(schoolId, classId, query);
  const orderBy = schoolRosterOrderBy(query);

  const [total, students] = await Promise.all([
    prisma.student.count({ where }),
    prisma.student.findMany({
      where,
      orderBy,
      skip: (page - 1) * perPage,
      take: perPage,
    }),
  ]);

  return {
    students,
    total,
    page,
    perPage,
    pageCount: Math.max(Math.ceil(total / perPage), 1),
  };
}

/** A student plus the class they currently sit in, or null when unplaced. */
export type RosterStudent = Student & { className: string | null };

/**
 * Filter and ordering for the school-wide roster, shared by the page and the
 * PDF export. Kept in one place on purpose: a download that quietly disagreed
 * with the list it was started from would be worse than no download at all.
 */
function schoolRosterWhere(schoolId: string, query: ClassRosterQuery) {
  const search = query.search?.trim();

  return {
    schoolId,
    // A deleted student is on no roster and in no export.
    deletedAt: null,
    ...(query.gender ? { gender: query.gender } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            {
              studentNumber: { contains: search, mode: "insensitive" as const },
            },
          ],
        }
      : {}),
  };
}

/**
 * The same filter, narrowed to one class. Built on `schoolRosterWhere` so the
 * two rosters cannot disagree about what a search or a status filter means.
 */
function classRosterWhere(
  schoolId: string,
  classId: string,
  query: ClassRosterQuery,
) {
  return {
    ...schoolRosterWhere(schoolId, query),
    enrollments: { some: { classId, schoolId, isActive: true } },
  };
}

function schoolRosterOrderBy(query: ClassRosterQuery) {
  const direction = query.direction ?? "asc";

  return query.sort === "studentNumber"
    ? [{ studentNumber: direction }]
    : query.sort === "dateOfBirth"
      ? [{ dateOfBirth: direction }]
      : [{ name: direction }];
}

export type SchoolRoster = {
  students: RosterStudent[];
  total: number;
  page: number;
  perPage: number;
  pageCount: number;
};

/**
 * Every student in the school, with the class they are currently enrolled in.
 *
 * The school-wide counterpart to `getClassRoster`. It deliberately does *not*
 * require an active enrolment: a student whose enrolment ended and was never
 * replaced would otherwise vanish from the only school-wide list there is,
 * which is exactly when someone needs to find them. Those rows come back with
 * `className: null` so the table can say so out loud.
 *
 * Filters, sort and pagination mirror `getClassRoster` so the same controls and
 * the same table work on both pages.
 */
export async function getSchoolRoster(
  schoolId: string,
  query: ClassRosterQuery = {},
): Promise<SchoolRoster> {
  const perPage = Math.min(Math.max(query.perPage ?? 20, 5), 100);
  const page = Math.max(query.page ?? 1, 1);

  const { academicYear } = await getAcademicContext(schoolId);

  const where = schoolRosterWhere(schoolId, query);
  const orderBy = schoolRosterOrderBy(query);

  const [total, students] = await Promise.all([
    prisma.student.count({ where }),
    prisma.student.findMany({
      where,
      orderBy,
      skip: (page - 1) * perPage,
      take: perPage,
      include: {
        enrollments: {
          where: {
            isActive: true,
            ...(academicYear ? { academicYearId: academicYear.id } : {}),
          },
          select: { class: { select: { name: true } } },
          take: 1,
        },
      },
    }),
  ]);

  return {
    // `enrollments` is dropped rather than passed on: it was only ever a way to
    // reach the class name, and leaving it would push an extra nested object
    // across the server/client boundary for every row.
    students: students.map(({ enrollments, ...student }) => ({
      ...student,
      className: enrollments[0]?.class.name ?? null,
    })),
    total,
    page,
    perPage,
    pageCount: Math.max(Math.ceil(total / perPage), 1),
  };
}

/**
 * Students in the school who are not already in this class, for the "move an
 * existing student" flow. Their current class is included so the form can say
 * where the student is coming from.
 */
export async function listStudentsOutsideClass(
  schoolId: string,
  classId: string,
) {
  const { academicYear } = await getAcademicContext(schoolId);

  const students = await prisma.student.findMany({
    where: {
      schoolId,
      status: StudentStatus.ACTIVE,
      deletedAt: null,
      NOT: { enrollments: { some: { classId, isActive: true } } },
    },
    orderBy: [{ name: "asc" }],
    include: {
      enrollments: {
        where: {
          isActive: true,
          ...(academicYear ? { academicYearId: academicYear.id } : {}),
        },
        select: { class: { select: { name: true } } },
        take: 1,
      },
    },
  });

  return students.map((student) => ({
    id: student.id,
    studentNumber: student.studentNumber,
    name: student.name,
    currentClass: student.enrollments[0]?.class.name ?? null,
  }));
}

/**
 * A ceiling rather than an expectation. The export is deliberately unpaginated
 * — a roster split across pages is not a roster — but an unbounded query behind
 * a URL anyone signed in can request is how one big school takes the server
 * down, so it stops here and the document says it was truncated.
 */
export const ROSTER_EXPORT_LIMIT = 5000;

/**
 * The same students `getSchoolRoster` would show for these filters, without
 * pagination, for the PDF export.
 *
 * Shares the filter and ordering helpers with the page, so the download always
 * matches the list it was started from.
 */
export async function listSchoolRosterForExport(
  schoolId: string,
  query: ClassRosterQuery = {},
): Promise<{ students: RosterStudent[]; total: number; truncated: boolean }> {
  const { academicYear } = await getAcademicContext(schoolId);

  const where = schoolRosterWhere(schoolId, query);

  const [total, students] = await Promise.all([
    prisma.student.count({ where }),
    prisma.student.findMany({
      where,
      orderBy: schoolRosterOrderBy(query),
      take: ROSTER_EXPORT_LIMIT,
      include: {
        enrollments: {
          where: {
            isActive: true,
            ...(academicYear ? { academicYearId: academicYear.id } : {}),
          },
          select: { class: { select: { name: true } } },
          take: 1,
        },
      },
    }),
  ]);

  return {
    students: students.map(({ enrollments, ...student }) => ({
      ...student,
      className: enrollments[0]?.class.name ?? null,
    })),
    total,
    truncated: total > students.length,
  };
}

/**
 * The students `getClassRoster` would show for these filters, without
 * pagination, for the class PDF.
 *
 * Shares the filter and ordering helpers with the class page, so the download
 * matches the roster it was started from. Rows carry no `className`: on a
 * class roster it is the same for every one of them, and the document names it
 * once in the heading instead of repeating it down every line.
 */
export async function listClassRosterForExport(
  schoolId: string,
  classId: string,
  query: ClassRosterQuery = {},
): Promise<{ students: RosterStudent[]; total: number; truncated: boolean }> {
  const where = classRosterWhere(schoolId, classId, query);

  const [total, students] = await Promise.all([
    prisma.student.count({ where }),
    prisma.student.findMany({
      where,
      orderBy: schoolRosterOrderBy(query),
      take: ROSTER_EXPORT_LIMIT,
    }),
  ]);

  return {
    students: students.map((student) => ({ ...student, className: null })),
    total,
    truncated: total > students.length,
  };
}

/** Profile view: the student plus their active class for the current year. */
export async function getStudentProfile(schoolId: string, studentId: string) {
  const { academicYear } = await getAcademicContext(schoolId);

  const student = await prisma.student.findFirst({
    where: { id: studentId, schoolId, deletedAt: null },
    include: {
      enrollments: {
        where: {
          ...(academicYear ? { academicYearId: academicYear.id } : {}),
        },
        orderBy: [{ isActive: "desc" }, { enrolledAt: "desc" }],
        include: { class: true, academicYear: true },
      },
    },
  });

  if (!student) {
    return null;
  }

  const currentEnrollment =
    student.enrollments.find((entry) => entry.isActive) ?? null;

  return { student, currentEnrollment, enrollments: student.enrollments };
}
