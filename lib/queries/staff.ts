import "server-only";

import { cache } from "react";

import type { SchoolAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import type { StaffMember } from "@/lib/generated/prisma/client";
import {
  EmploymentType,
  SchoolRole,
  StaffAttendanceStatus,
  StaffPosition,
  StaffStatus,
} from "@/lib/generated/prisma/enums";
import { positionLabelsFor } from "@/lib/format";
import { getAcademicContext } from "@/lib/queries/academic";
import { upcomingLessonsWhere } from "@/lib/staff-edit";
import {
  managesDiscipline,
  managesStudies,
  managesViolations,
  NON_TEACHING_POSITIONS,
  seesAllStaff,
  TEACHING_POSITIONS,
} from "@/lib/staff";
import {
  formatStaffNumber,
  highestIssuedStaffSequence,
} from "@/lib/staff-numbers";
import { wordingFor } from "@/lib/wording";

/**
 * Reads for the Staff feature.
 *
 * Every function takes `schoolId` and filters on it. Callers are expected to
 * have cleared `requireSchoolAccess` first and to pass the school it returned,
 * never a value taken straight off the URL.
 */

export type StaffOverview = {
  total: number;
  teaching: number;
  nonTeaching: number;
  onLeave: number;
};

/**
 * The four directory figures, counted in the database.
 *
 * "Total" excludes people who have left: a resigned or retired member stays in
 * the record for history, but counting them would overstate the payroll.
 */
export async function getStaffOverview(
  schoolId: string,
): Promise<StaffOverview> {
  const employed = {
    schoolId,
    deletedAt: null,
    status: {
      in: [StaffStatus.ACTIVE, StaffStatus.ON_LEAVE, StaffStatus.SUSPENDED],
    },
  };

  const [total, teaching, nonTeaching, onLeave] = await Promise.all([
    prisma.staffMember.count({ where: employed }),
    prisma.staffMember.count({
      where: { ...employed, position: { in: [...TEACHING_POSITIONS] } },
    }),
    prisma.staffMember.count({
      where: { ...employed, position: { in: [...NON_TEACHING_POSITIONS] } },
    }),
    prisma.staffMember.count({
      where: { schoolId, status: StaffStatus.ON_LEAVE, deletedAt: null },
    }),
  ]);

  return { total, teaching, nonTeaching, onLeave };
}

export type StaffDirectoryQuery = {
  search?: string;
  position?: StaffPosition;
  employmentType?: EmploymentType;
  status?: StaffStatus;
  sort?: "name" | "staffNumber" | "hireDate" | "position";
  direction?: "asc" | "desc";
  page?: number;
  perPage?: number;
};

export type StaffDirectory = {
  members: StaffMember[];
  total: number;
  page: number;
  perPage: number;
  pageCount: number;
};

/**
 * The staff list, with search, filter, sort and pagination applied in the
 * database. The page passes URL search params straight through, so the table
 * state is shareable and survives a reload.
 */
export async function getStaffDirectory(
  schoolId: string,
  query: StaffDirectoryQuery = {},
): Promise<StaffDirectory> {
  const perPage = Math.min(Math.max(query.perPage ?? 20, 5), 100);
  const page = Math.max(query.page ?? 1, 1);

  const where = staffDirectoryWhere(schoolId, query);
  const orderBy = staffDirectoryOrderBy(query);

  const [total, members] = await Promise.all([
    prisma.staffMember.count({ where }),
    prisma.staffMember.findMany({
      where,
      orderBy,
      skip: (page - 1) * perPage,
      take: perPage,
    }),
  ]);

  return {
    members,
    total,
    page,
    perPage,
    pageCount: Math.max(Math.ceil(total / perPage), 1),
  };
}

/** A ceiling for the directory export, as ROSTER_EXPORT_LIMIT is for students. */
export const STAFF_EXPORT_LIMIT = 5000;

/**
 * The staff `getStaffDirectory` would show for these filters, without
 * pagination, for the Excel export. Shares the filter and ordering helpers
 * with the page, so the download matches the list it was started from.
 */
export async function listStaffDirectoryForExport(
  schoolId: string,
  query: StaffDirectoryQuery = {},
): Promise<{ members: StaffMember[]; total: number; truncated: boolean }> {
  const where = staffDirectoryWhere(schoolId, query);

  const [total, members] = await Promise.all([
    prisma.staffMember.count({ where }),
    prisma.staffMember.findMany({
      where,
      orderBy: staffDirectoryOrderBy(query),
      take: STAFF_EXPORT_LIMIT,
    }),
  ]);

  return { members, total, truncated: total > members.length };
}

function staffDirectoryWhere(schoolId: string, query: StaffDirectoryQuery) {
  const search = query.search?.trim();

  return {
    schoolId,
    // A deleted staff member is in no list and no export.
    deletedAt: null,
    ...(query.position ? { position: query.position } : {}),
    ...(query.employmentType ? { employmentType: query.employmentType } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            { staffNumber: { contains: search, mode: "insensitive" as const } },
            { email: { contains: search, mode: "insensitive" as const } },
            { department: { contains: search, mode: "insensitive" as const } },
            { positionOther: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
}

function staffDirectoryOrderBy(query: StaffDirectoryQuery) {
  const direction = query.direction ?? "asc";

  return query.sort === "staffNumber"
    ? [{ staffNumber: direction }]
    : query.sort === "hireDate"
      ? [{ hireDate: direction }]
      : query.sort === "position"
        ? [{ position: direction }, { name: "asc" as const }]
        : [{ name: direction }];
}

/** A staff member, but only if they belong to this school. */
export async function findStaffInSchool(schoolId: string, staffId: string) {
  return prisma.staffMember.findFirst({
    where: { id: staffId, schoolId, deletedAt: null },
  });
}

/**
 * The signed-in user's own staff record in this school, if their login is
 * linked to one.
 *
 * Request-cached: the layouts and the page each ask.
 */
export const findOwnStaffMember = cache(
  async (schoolId: string, userId: string) =>
    prisma.staffMember.findFirst({
      where: { schoolId, userId, deletedAt: null },
      select: {
        id: true,
        position: true,
        status: true,
        studiesManager: true,
        disciplineManager: true,
      },
    }),
);

/**
 * The one decision every Staff page, export and action defers to: does this
 * user see the whole staff, or only their own record? See `seesAllStaff`.
 */
export async function getStaffVisibility(access: SchoolAccess) {
  const own =
    access.role === SchoolRole.STAFF
      ? await findOwnStaffMember(access.school.id, access.user.id)
      : null;

  return { all: seesAllStaff(access.role, own), ownId: own?.id ?? null };
}

/**
 * Administrators, monitors and the head teacher — everyone but ordinary staff.
 * The same line as `seesAllStaff`, under a name that reads right outside the
 * Staff feature, e.g. for who may call a guardian.
 */
export async function isSeniorMember(access: SchoolAccess) {
  return (await getStaffVisibility(access)).all;
}

/** Administrators, monitors, the DOS and Studies managers: who manages Studies. See `managesStudies`. */
export async function canManageStudies(access: SchoolAccess) {
  const own =
    access.role === SchoolRole.STAFF
      ? await findOwnStaffMember(access.school.id, access.user.id)
      : null;

  return managesStudies(access.role, own);
}

/** Whether this user may change the school's violations: see `managesViolations`. */
export async function canManageViolations(access: SchoolAccess) {
  const own =
    access.role === SchoolRole.STAFF
      ? await findOwnStaffMember(access.school.id, access.user.id)
      : null;

  return managesViolations(access.role, own);
}

/** Administrators, monitors and Discipline managers: who manages Discipline. See `managesDiscipline`. */
export async function canManageDiscipline(access: SchoolAccess) {
  const own =
    access.role === SchoolRole.STAFF
      ? await findOwnStaffMember(access.school.id, access.user.id)
      : null;

  return managesDiscipline(access.role, own);
}

/**
 * The next staff number for this school, e.g. KHA-STF-0013 — one past the
 * highest already issued.
 *
 * A suggestion, not a reservation, exactly like `nextStudentNumber`: the
 * (schoolId, staffNumber) unique index decides, and the caller retries.
 */
export async function nextStaffNumber(schoolId: string): Promise<string> {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { studentNumberPrefix: true },
  });
  const prefix = school?.studentNumberPrefix ?? "STF";
  const highest = await highestIssuedStaffSequence(prisma, schoolId, prefix);

  return formatStaffNumber(prefix, highest + 1);
}

/**
 * Profile view: the staff member plus the login account they are linked to, if
 * any. Scoped to the school, so another school's id is simply not found.
 */
export async function getStaffProfile(schoolId: string, staffId: string) {
  return prisma.staffMember.findFirst({
    where: { id: staffId, schoolId, deletedAt: null },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          username: true,
          phone: true,
          isActive: true,
          mustChangePassword: true,
          systemRole: true,
          // Every school the login opens, to decide who may reset it.
          memberships: { select: { schoolId: true, role: true, isActive: true } },
        },
      },
      // Who last made them a Studies manager, or stopped it (2026-12-16).
      studiesManagerSetBy: { select: { name: true } },
      // And a Discipline manager (2026-12-16).
      disciplineManagerSetBy: { select: { name: true } },
    },
  });
}

/**
 * The profile, if this user may see it: any profile in the school for an
 * administrator, monitor or the head teacher; only their own for other staff.
 * Anything else is simply not found, exactly like another school's staff id.
 * The profile page and its download both ask here.
 */
export async function findVisibleStaffProfile(access: SchoolAccess, staffId: string) {
  const [member, visibility] = await Promise.all([
    getStaffProfile(access.school.id, staffId),
    getStaffVisibility(access),
  ]);

  if (!member) {
    return null;
  }

  if (!visibility.all && member.id !== visibility.ownId) {
    return null;
  }

  return member;
}

/**
 * A staff member's assignments for the current academic year, active ones
 * first. Ended posts are kept and shown as history rather than hidden.
 */
export async function listStaffAssignments(
  schoolId: string,
  staffMemberId: string,
) {
  const { academicYear } = await getAcademicContext(schoolId);

  return prisma.staffAssignment.findMany({
    where: {
      schoolId,
      staffMemberId,
      ...(academicYear ? { academicYearId: academicYear.id } : {}),
    },
    orderBy: [{ isActive: "desc" }, { assignedAt: "desc" }],
    include: {
      class: { select: { id: true, name: true, level: true } },
      subject: { select: { id: true, name: true, code: true, level: true } },
      academicYear: { select: { id: true, name: true } },
    },
  });
}

/** Classes in the current academic year, for the assignment form. */
export async function listAssignableClasses(schoolId: string) {
  const { academicYear } = await getAcademicContext(schoolId);

  return prisma.physicalClass.findMany({
    where: {
      schoolId,
      ...(academicYear ? { academicYearId: academicYear.id } : {}),
    },
    orderBy: [{ level: "asc" }, { name: "asc" }],
    select: { id: true, name: true, level: true, trade: { select: { name: true } } },
  });
}

/**
 * Active subjects, for the assignment form. Each belongs to one level (and at
 * TVET perhaps one trade), so both are carried for the label; sorted into
 * teaching order by the caller.
 */
export async function listSubjects(schoolId: string) {
  return prisma.subject.findMany({
    where: { schoolId, isActive: true },
    orderBy: [{ level: "asc" }, { trade: { name: "asc" } }, { name: "asc" }],
    select: { id: true, name: true, code: true, level: true, trade: { select: { name: true } } },
  });
}

export type AttendanceSummary = {
  recorded: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  onLeave: number;
  /** Present or late, as a percentage of days recorded. Null when none are. */
  attendanceRate: number | null;
};

/**
 * Attendance for one staff member in the current term, newest first, with a
 * summary counted in the database rather than over the returned page.
 */
export async function getStaffAttendance(
  schoolId: string,
  staffMemberId: string,
  limit = 14,
) {
  const { term } = await getAcademicContext(schoolId);

  if (!term) {
    return {
      term: null,
      records: [],
      summary: {
        recorded: 0,
        present: 0,
        late: 0,
        absent: 0,
        excused: 0,
        onLeave: 0,
        attendanceRate: null,
      } satisfies AttendanceSummary,
    };
  }

  const where = { schoolId, staffMemberId, termId: term.id };

  const [records, grouped] = await Promise.all([
    prisma.staffAttendanceRecord.findMany({
      where,
      orderBy: { date: "desc" },
      take: limit,
      include: { recordedBy: { select: { id: true, name: true } } },
    }),
    prisma.staffAttendanceRecord.groupBy({
      by: ["status"],
      where,
      _count: { _all: true },
    }),
  ]);

  const countOf = (status: StaffAttendanceStatus) =>
    grouped.find((row) => row.status === status)?._count._all ?? 0;

  const present = countOf(StaffAttendanceStatus.PRESENT);
  const late = countOf(StaffAttendanceStatus.LATE);
  const absent = countOf(StaffAttendanceStatus.ABSENT);
  const excused = countOf(StaffAttendanceStatus.EXCUSED);
  const onLeave = countOf(StaffAttendanceStatus.ON_LEAVE);
  const recorded = present + late + absent + excused + onLeave;

  return {
    term,
    records,
    summary: {
      recorded,
      present,
      late,
      absent,
      excused,
      onLeave,
      // Turning up late is still turning up; on-leave days are not absences.
      attendanceRate:
        recorded === 0 ? null : Math.round(((present + late) / recorded) * 100),
    } satisfies AttendanceSummary,
  };
}

/** Leave requests for one staff member, newest first. */
export async function listStaffLeave(schoolId: string, staffMemberId: string) {
  return prisma.staffLeaveRequest.findMany({
    where: { schoolId, staffMemberId },
    orderBy: [{ startDate: "desc" }],
    include: {
      requestedBy: { select: { id: true, name: true } },
      decidedBy: { select: { id: true, name: true } },
    },
  });
}

/**
 * Completed years of service at this school.
 *
 * Derived rather than stored, for the same reason leave days are: a stored
 * figure is wrong the day after it is written.
 */
export function yearsOfService(hireDate: Date, endDate: Date | null) {
  const until = endDate ?? new Date();
  const years = (until.getTime() - hireDate.getTime()) / 31_557_600_000;

  return Math.max(Math.floor(years), 0);
}

/**
 * What a staff member's teaching amounts to now, for Edit details to say what
 * leaving or a non-teaching position would end.
 */
export async function getStaffTeachingLoad(schoolId: string, staffMemberId: string) {
  const [posts, subjects, lessons] = await Promise.all([
    prisma.staffAssignment.count({ where: { schoolId, staffMemberId, isActive: true } }),
    prisma.subjectTeacher.count({ where: { schoolId, staffMemberId, isActive: true } }),
    prisma.timetableEntry.count({ where: upcomingLessonsWhere(schoolId, staffMemberId) }),
  ]);

  return { posts, subjects, lessons };
}

export type StaffTeachingLoad = Awaited<ReturnType<typeof getStaffTeachingLoad>>;

/**
 * The name printed as the School Manager on a TVET learner's report
 * (2026-12-16): the school's head teacher, in post (active or on leave) and not
 * deleted; with more than one, the longest serving. Null when there is none,
 * and the report then prints only the signature line.
 */
export async function findSchoolManagerName(schoolId: string): Promise<string | null> {
  const member = await prisma.staffMember.findFirst({
    where: {
      schoolId,
      position: StaffPosition.HEAD_TEACHER,
      status: { in: [StaffStatus.ACTIVE, StaffStatus.ON_LEAVE] },
      deletedAt: null,
    },
    orderBy: [{ hireDate: "asc" }, { createdAt: "asc" }],
    select: { name: true },
  });

  return member?.name ?? null;
}

/**
 * The staff position names a school uses: at a TVET school the head teacher
 * is the School Manager. Cached for the request, for reads that only have the
 * school's id.
 */
export const getPositionLabels = cache(async (schoolId: string) => {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { category: true },
  });

  return positionLabelsFor(school ? wordingFor(school) : undefined);
});
