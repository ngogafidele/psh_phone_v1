import "server-only";

import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { SmsStatus } from "@/lib/generated/prisma/enums";
import {
  permissionStatusWhere,
  startOfKigaliDay,
  type PermissionStatus,
} from "@/lib/permissions";

/**
 * Server-side reads for the Permissions feature. Every query is scoped by the
 * `schoolId` the caller resolved through `requireSchoolAccess`, never one taken
 * off the request.
 */

export const PERMISSIONS_PER_PAGE = 25;

export type PermissionRow = {
  id: string;
  createdAt: Date;
  destination: string;
  reason: string;
  departsAt: Date;
  returnsBy: Date;
  returnedAt: Date | null;
  student: {
    id: string;
    studentNumber: string;
    name: string;
    /** A flag, not the number: whether Parent 1 can be texted at all. */
    hasParent1Phone: boolean;
  };
  grantedBy: string;
  returnRecordedBy: string | null;
  /** The latest text to the guardian about this permission, if one was sent. */
  guardianNotice: { id: string; status: SmsStatus } | null;
};

export type PermissionList = {
  permissions: PermissionRow[];
  total: number;
  page: number;
  perPage: number;
  pageCount: number;
};

/** A ceiling for the log's download, as ROSTER_EXPORT_LIMIT is for students. */
export const PERMISSIONS_EXPORT_LIMIT = 5000;

/** The log's filter, shared by the page and its download. */
function permissionListWhere(
  schoolId: string,
  status: PermissionStatus | undefined,
  now: Date,
): Prisma.StudentPermissionWhereInput {
  return {
    schoolId,
    // A deleted student's permissions leave the log with them.
    student: { deletedAt: null },
    ...(status ? permissionStatusWhere(status, now) : {}),
  };
}

/** Newest first: the list is a log of what was granted, as it was granted. */
const PERMISSION_ORDER: Prisma.StudentPermissionOrderByWithRelationInput[] = [
  { createdAt: "desc" },
  { id: "desc" },
];

const PERMISSION_INCLUDE = {
  student: {
    select: {
      id: true,
      studentNumber: true,
      name: true,
      parent1Phone: true,
    },
  },
  grantedBy: { select: { name: true } },
  returnRecordedBy: { select: { name: true } },
  smsMessages: {
    orderBy: { createdAt: "desc" },
    take: 1,
    select: { id: true, status: true },
  },
} satisfies Prisma.StudentPermissionInclude;

type PermissionRecord = Prisma.StudentPermissionGetPayload<{
  include: typeof PERMISSION_INCLUDE;
}>;

export async function listPermissions(
  schoolId: string,
  query: { status?: PermissionStatus; page?: number } = {},
  now: Date = new Date(),
): Promise<PermissionList> {
  const where = permissionListWhere(schoolId, query.status, now);

  const total = await prisma.studentPermission.count({ where });
  const pageCount = Math.max(Math.ceil(total / PERMISSIONS_PER_PAGE), 1);
  const page = Math.min(Math.max(Math.trunc(query.page ?? 1), 1), pageCount);

  const rows = await prisma.studentPermission.findMany({
    where,
    orderBy: PERMISSION_ORDER,
    skip: (page - 1) * PERMISSIONS_PER_PAGE,
    take: PERMISSIONS_PER_PAGE,
    include: PERMISSION_INCLUDE,
  });

  return {
    permissions: rows.map(toPermissionRow),
    total,
    page,
    perPage: PERMISSIONS_PER_PAGE,
    pageCount,
  };
}

/**
 * Every permission the page would list for this status, unpaginated, for the
 * download; the same filter and order as the page.
 */
export async function listPermissionsForExport(
  schoolId: string,
  status: PermissionStatus | undefined,
  now: Date,
): Promise<{ permissions: PermissionRow[]; total: number; truncated: boolean }> {
  const where = permissionListWhere(schoolId, status, now);

  const [total, rows] = await Promise.all([
    prisma.studentPermission.count({ where }),
    prisma.studentPermission.findMany({
      where,
      orderBy: PERMISSION_ORDER,
      take: PERMISSIONS_EXPORT_LIMIT,
      include: PERMISSION_INCLUDE,
    }),
  ]);

  return { permissions: rows.map(toPermissionRow), total, truncated: total > rows.length };
}

function toPermissionRow(row: PermissionRecord): PermissionRow {
  return {
    id: row.id,
    createdAt: row.createdAt,
    destination: row.destination,
    reason: row.reason,
    departsAt: row.departsAt,
    returnsBy: row.returnsBy,
    returnedAt: row.returnedAt,
    student: {
      id: row.student.id,
      studentNumber: row.student.studentNumber,
      name: row.student.name,
      hasParent1Phone: Boolean(row.student.parent1Phone?.trim()),
    },
    grantedBy: row.grantedBy.name,
    returnRecordedBy: row.returnRecordedBy?.name ?? null,
    guardianNotice: row.smsMessages[0] ?? null,
  };
}

export type PermissionSummary = Record<PermissionStatus, number> & {
  all: number;
  grantedToday: number;
};

/** The counts behind the stat cards and the status filter. */
export async function getPermissionSummary(
  schoolId: string,
  now: Date = new Date(),
): Promise<PermissionSummary> {
  const count = (where: Prisma.StudentPermissionWhereInput = {}) =>
    prisma.studentPermission.count({
      where: { schoolId, student: { deletedAt: null }, ...where },
    });

  const [all, upcoming, out, overdue, returned, grantedToday] =
    await Promise.all([
      count(),
      count(permissionStatusWhere("upcoming", now)),
      count(permissionStatusWhere("out", now)),
      count(permissionStatusWhere("overdue", now)),
      count(permissionStatusWhere("returned", now)),
      count({ createdAt: { gte: startOfKigaliDay(now) } }),
    ]);

  return { all, upcoming, out, overdue, returned, grantedToday };
}

/**
 * One permission for its printable slip, or null when it is not this school's
 * (or its student was deleted), so the slip route answers 404 for it and for
 * a made-up id alike.
 */
export async function findPermissionForSlip(schoolId: string, permissionId: string) {
  return prisma.studentPermission.findFirst({
    where: { id: permissionId, schoolId, student: { deletedAt: null } },
    include: {
      student: { select: { id: true, name: true, studentNumber: true } },
      grantedBy: { select: { name: true } },
      returnRecordedBy: { select: { name: true } },
    },
  });
}

/**
 * The class the student was in when the permission was granted, so a slip
 * reprinted after a move still shows the class it was given in. Falls back
 * to their current class, and null when they have none.
 */
export async function slipClassName(schoolId: string, studentId: string, moment: Date) {
  const then = await prisma.studentClassEnrollment.findFirst({
    where: {
      schoolId,
      studentId,
      enrolledAt: { lte: moment },
      OR: [{ endedAt: null }, { endedAt: { gt: moment } }],
    },
    orderBy: { enrolledAt: "desc" },
    select: { class: { select: { name: true } } },
  });

  if (then) {
    return then.class.name;
  }

  const now = await prisma.studentClassEnrollment.findFirst({
    where: { schoolId, studentId, isActive: true },
    orderBy: { enrolledAt: "desc" },
    select: { class: { select: { name: true } } },
  });

  return now?.class.name ?? null;
}
