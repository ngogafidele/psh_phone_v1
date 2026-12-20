import "server-only";

import { canUseFeature } from "@/lib/authz";
import { EmploymentType, SchoolRole, StaffPosition, StaffStatus, SystemRole } from "@/lib/generated/prisma/enums";
import type { SchoolView } from "@/lib/mobile/registry";
import {
  findVisibleStaffProfile,
  getStaffAttendance,
  getStaffDirectory,
  getStaffOverview,
  getStaffTeachingLoad,
  getStaffVisibility,
  listAssignableClasses,
  listStaffAssignments,
  listStaffLeave,
  listSubjects,
  nextStaffNumber,
  yearsOfService,
} from "@/lib/queries/staff";
import { canResetStaffLogin } from "@/lib/staff";
import { levelOrder } from "@/lib/studies";

import { pageAccess } from "./common";

/** The staff list, as the website's Staff page shows it. */
const staffList: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "staff");
  const canAdd = access.role !== SchoolRole.STAFF;
  const visibility = await getStaffVisibility(access);
  const [overview, directory, suggestedNumber] = await Promise.all([
    getStaffOverview(access.school.id),
    getStaffDirectory(access.school.id, {
      search: args.opt("q"),
      position: args.pick("position", Object.values(StaffPosition)),
      employmentType: args.pick("employment", Object.values(EmploymentType)),
      status: args.pick("status", Object.values(StaffStatus)),
      sort: args.pick("sort", ["name", "staffNumber", "position", "hireDate"] as const),
      direction: args.pick("direction", ["asc", "desc"] as const),
      page: args.optInt("page") ?? 1,
    }),
    canAdd ? nextStaffNumber(access.school.id) : Promise.resolve(null),
  ]);

  return {
    overview,
    directory,
    suggestedNumber,
    canAdd,
    seesAll: visibility.all,
    ownId: visibility.ownId,
    viewer: access.role === "SYSTEM_MONITOR" ? "monitor" : "school",
  };
};

/** A staff profile: details, posts, attendance and leave. */
const staffProfile: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "staff");
  const { school, role, user, isMonitor } = access;
  const member = await findVisibleStaffProfile(access, args.str("staffId"));

  if (!member) {
    return null;
  }

  const [assignments, classes, subjects, attendance, leave, showStudies, showDiscipline] = await Promise.all([
    listStaffAssignments(school.id, member.id),
    listAssignableClasses(school.id),
    listSubjects(school.id),
    getStaffAttendance(school.id, member.id),
    listStaffLeave(school.id, member.id),
    canUseFeature(access, "studies"),
    canUseFeature(access, "discipline"),
  ]);

  const account = member.user;
  const membershipHere =
    account?.memberships.find((membership) => membership.schoolId === school.id && membership.isActive) ?? null;
  const canEditDetails = isMonitor || role !== SchoolRole.STAFF;
  const inLevelOrder = levelOrder(school);

  return {
    member: {
      ...member,
      // Which other schools the login opens is not this school's business.
      user: account
        ? {
            id: account.id,
            name: account.name,
            email: account.email,
            username: account.username,
            phone: account.phone,
            isActive: account.isActive,
            mustChangePassword: account.mustChangePassword,
            systemRole: account.systemRole,
          }
        : null,
    },
    membershipHere,
    service: yearsOfService(member.hireDate, member.endDate),
    assignments,
    classes,
    subjects: [...subjects].sort((a, b) => inLevelOrder(a.level, b.level)),
    attendance,
    leave,
    load: canEditDetails ? await getStaffTeachingLoad(school.id, member.id) : null,
    canManageAssignments: role !== SchoolRole.STAFF,
    canResetPassword:
      account !== null &&
      account.isActive &&
      account.id !== user.id &&
      (role === "SYSTEM_MONITOR"
        ? account.systemRole === SystemRole.USER
        : role === SchoolRole.SCHOOL_ADMIN && canResetStaffLogin(account, school.id)),
    canChangeRole: role !== SchoolRole.STAFF && membershipHere !== null && account?.id !== user.id,
    canEditDetails,
    canEditPhoto: role !== SchoolRole.STAFF,
    canDelete: role === "SYSTEM_MONITOR",
    showStudies,
    canSetStudiesManager: (isMonitor || role !== SchoolRole.STAFF) && member.position !== StaffPosition.DOS,
    showDiscipline,
    canSetDisciplineManager: isMonitor || role !== SchoolRole.STAFF,
    isMatronOrPatron: member.position === StaffPosition.MATRON || member.position === StaffPosition.PATRON,
    viewer: role === "SYSTEM_MONITOR" ? "monitor" : "school",
  };
};

export const STAFF_VIEWS = {
  "staff.list": staffList,
  "staff.profile": staffProfile,
} satisfies Record<string, SchoolView>;
