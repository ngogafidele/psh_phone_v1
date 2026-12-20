import "server-only";

import { getAccessibleSchools, type AuthUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isSwitchableFeature, type FeatureKey } from "@/lib/features";
import type { School } from "@/lib/generated/prisma/client";
import { SchoolRole, StudentStatus, SystemRole } from "@/lib/generated/prisma/enums";

export type SchoolWithStats = School & {
  studentCount: number;
  /**
   * People who can sign in to this school: an active membership on an active
   * account. System Monitors hold no membership, so they are not counted.
   */
  userCount: number;
  /** Features a System Monitor has switched off for this school. */
  switchedOff: FeatureKey[];
};

/**
 * Every school the user may see, with its active-student and user counts.
 *
 * Each count is a single grouped query rather than one per school, so the
 * page costs the same round trips whether there are three schools or three
 * hundred.
 */
export async function listSchoolsForUser(
  user: AuthUser,
): Promise<SchoolWithStats[]> {
  const schools = await getAccessibleSchools(user);

  if (schools.length === 0) {
    return [];
  }

  const schoolIds = schools.map((school) => school.id);

  const [students, users, switchedOff] = await Promise.all([
    prisma.student.groupBy({
      by: ["schoolId"],
      where: { schoolId: { in: schoolIds }, status: StudentStatus.ACTIVE, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.schoolMembership.groupBy({
      by: ["schoolId"],
      where: { schoolId: { in: schoolIds }, isActive: true, user: { isActive: true } },
      _count: { _all: true },
    }),
    prisma.schoolFeatureSetting.findMany({
      where: { schoolId: { in: schoolIds }, enabled: false },
      select: { schoolId: true, feature: true },
    }),
  ]);

  const studentsBySchool = new Map(students.map((row) => [row.schoolId, row._count._all]));
  const usersBySchool = new Map(users.map((row) => [row.schoolId, row._count._all]));
  const offBySchool = new Map<string, FeatureKey[]>();

  for (const { schoolId, feature } of switchedOff) {
    if (isSwitchableFeature(feature)) {
      offBySchool.set(schoolId, [...(offBySchool.get(schoolId) ?? []), feature]);
    }
  }

  return schools.map((school) => ({
    ...school,
    studentCount: studentsBySchool.get(school.id) ?? 0,
    userCount: usersBySchool.get(school.id) ?? 0,
    switchedOff: offBySchool.get(school.id) ?? [],
  }));
}

export type SchoolAdministrator = {
  membershipId: string;
  school: { id: string; name: string };
  user: {
    id: string;
    name: string;
    email: string | null;
    username: string | null;
    phone: string | null;
    isActive: boolean;
    /** Still on the temporary password they were issued. */
    mustChangePassword: boolean;
  };
  membershipActive: boolean;
};

/**
 * Every school administrator on the system, for the System Monitor. Those still
 * on an unchanged temporary password come first, since they are the ones a
 * monitor is most likely to be asked about.
 *
 * Unscoped by design: only `/system`, behind `requireSystemMonitor`, calls it.
 */
export type SystemMonitorRow = {
  id: string;
  name: string;
  email: string | null;
  username: string | null;
  phone: string | null;
  isActive: boolean;
  /** Still on the temporary password they were issued. */
  mustChangePassword: boolean;
};

/**
 * Every System Monitor, active ones first. Unscoped by design: only `/system`,
 * behind `requireSystemMonitor`, calls it.
 */
export async function listSystemMonitors(): Promise<SystemMonitorRow[]> {
  return prisma.user.findMany({
    where: { systemRole: SystemRole.SYSTEM_MONITOR },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      username: true,
      phone: true,
      isActive: true,
      mustChangePassword: true,
    },
  });
}

export async function listSchoolAdministrators(): Promise<SchoolAdministrator[]> {
  const memberships = await prisma.schoolMembership.findMany({
    where: { role: SchoolRole.SCHOOL_ADMIN },
    select: {
      id: true,
      isActive: true,
      school: { select: { id: true, name: true } },
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          username: true,
          phone: true,
          isActive: true,
          mustChangePassword: true,
        },
      },
    },
    orderBy: [{ school: { name: "asc" } }, { user: { name: "asc" } }],
  });

  return memberships
    .map((membership) => ({
      membershipId: membership.id,
      school: membership.school,
      user: membership.user,
      membershipActive: membership.isActive,
    }))
    .sort(
      (a, b) => Number(b.user.mustChangePassword) - Number(a.user.mustChangePassword),
    );
}

export async function getSchoolAdminPhone(
  schoolId: string,
): Promise<string | null> {
  const admins = await prisma.staffMember.findMany({
    where: {
      schoolId,
      deletedAt: null,
      phone: { not: null },
      user: {
        isActive: true,
        memberships: {
          some: {
            schoolId,
            role: SchoolRole.SCHOOL_ADMIN,
            isActive: true,
          },
        },
      },
    },
    select: { phone: true },
    orderBy: { updatedAt: "desc" },
    take: 5,
  });

  return admins.map((admin) => admin.phone?.trim()).find(Boolean) ?? null;
}

/**
 * The number at the bottom of an SMS to parents (2026-10-30, asked for by the
 * user): the sender's own — the phone on their staff record in this school,
 * else their login's mobile — or, when they have none, a school
 * administrator's (`getSchoolAdminPhone`), so a parent always has someone to
 * call. A System Monitor is not the school's, so their own number is never used.
 */
export async function getContactPhone(
  schoolId: string,
  senderId: string,
): Promise<string | null> {
  const [sender, staff] = await Promise.all([
    prisma.user.findUnique({
      where: { id: senderId },
      select: { phone: true, systemRole: true },
    }),
    prisma.staffMember.findFirst({
      where: { schoolId, userId: senderId, deletedAt: null },
      select: { phone: true },
    }),
  ]);

  const own =
    sender && sender.systemRole !== SystemRole.SYSTEM_MONITOR
      ? staff?.phone?.trim() || localMobile(sender.phone)
      : null;

  return own || getSchoolAdminPhone(schoolId);
}

/** A login's stored "+250788123456" as a parent would dial it: "0788123456". */
function localMobile(e164: string | null) {
  return e164?.startsWith("+250") ? `0${e164.slice(4)}` : e164;
}

export type SystemTotals = {
  schools: number;
  activeSchools: number;
  students: number;
};

/** Totals across only the schools this user may see. */
export function summariseSchools(schools: SchoolWithStats[]): SystemTotals {
  return {
    schools: schools.length,
    activeSchools: schools.filter((school) => school.isActive).length,
    students: schools.reduce((total, school) => total + school.studentCount, 0),
  };
}
