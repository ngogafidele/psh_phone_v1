import "server-only";

import { levelsForSchool, sectionsOf } from "@/lib/academic-levels";
import { canUseFeature } from "@/lib/authz";
import { isDeletableYear } from "@/lib/class-delete";
import { FEATURES } from "@/lib/features";
import {
  EMPLOYMENT_TYPE_LABELS,
  GENDER_LABELS,
  LEAVE_STATUS_LABELS,
  LEAVE_TYPE_LABELS,
  positionLabelsFor,
  RESIDENCY_LABELS,
  SCHOOL_CATEGORY_LABELS,
  SCHOOL_ROLE_LABELS,
  SECTION_LABELS,
  STAFF_ASSIGNMENT_ROLE_LABELS,
  STAFF_ATTENDANCE_STATUS_LABELS,
  STAFF_STATUS_LABELS,
  STUDENT_STATUS_LABELS,
  VIOLATION_CATEGORY_LABELS,
} from "@/lib/format";
import { SchoolRole, StudentStatus } from "@/lib/generated/prisma/enums";
import { normaliseRwandanPhone } from "@/lib/messaging/provider";
import type { SchoolView } from "@/lib/mobile/registry";
import { getFeatureNav } from "@/lib/navigation";
import { getAcademicContext, listAcademicYears } from "@/lib/queries/academic";
import { getDashboardStats } from "@/lib/queries/dashboard";
import { listExpelledFromClass } from "@/lib/queries/discipline";
import { listClassTerms } from "@/lib/queries/marks";
import { canManageStudies, isSeniorMember } from "@/lib/queries/staff";
import {
  findClassInSchool,
  getClassRoster,
  getSchoolRoster,
  getStudentOverview,
  getStudentProfile,
  listClassesWithCounts,
  listStudentsOutsideClass,
  nextStudentNumber,
} from "@/lib/queries/students";
import { listTradeOptions } from "@/lib/queries/studies";
import { wordingFor } from "@/lib/wording";

import { pageAccess, rosterQuery } from "./common";

/**
 * The school's frame (the school layout and sidebar): who, where, which
 * features this person is offered, and the school's wording. Every phone
 * screen in a school reads it once.
 */
const school: SchoolView = async ({ schoolId }) => {
  const access = await pageAccess(schoolId);
  const [{ academicYear, term }, nav] = await Promise.all([
    getAcademicContext(access.school.id),
    getFeatureNav(access),
  ]);

  return {
    school: {
      id: access.school.id,
      name: access.school.name,
      category: access.school.category,
      type: access.school.type,
      residency: access.school.residency,
      location: access.school.location,
      logoPublicId: access.school.logoPublicId,
      phone: access.school.phone,
      email: access.school.email,
      postalAddress: access.school.postalAddress,
    },
    user: { id: access.user.id, name: access.user.name },
    role: access.role,
    isMonitor: access.isMonitor,
    wording: wordingFor(access.school),
    levels: levelsForSchool(access.school),
    sections: sectionsOf(access.school),
    features: FEATURES.filter((feature) => !nav.hidden.includes(feature.key)).map((feature) => ({
      key: feature.key,
      name: feature.name,
      description: feature.description,
    })),
    settings: nav.settings,
    academicYear,
    term,
    cloudinaryCloudName: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ?? null,
    // The website's own words for each value, so the phone never invents its own.
    labels: {
      role: SCHOOL_ROLE_LABELS,
      category: SCHOOL_CATEGORY_LABELS,
      residency: RESIDENCY_LABELS,
      section: SECTION_LABELS,
      gender: GENDER_LABELS,
      studentStatus: STUDENT_STATUS_LABELS,
      violationCategory: VIOLATION_CATEGORY_LABELS,
      position: positionLabelsFor(wordingFor(access.school)),
      employmentType: EMPLOYMENT_TYPE_LABELS,
      staffStatus: STAFF_STATUS_LABELS,
      assignmentRole: STAFF_ASSIGNMENT_ROLE_LABELS,
      attendanceStatus: STAFF_ATTENDANCE_STATUS_LABELS,
      leaveType: LEAVE_TYPE_LABELS,
      leaveStatus: LEAVE_STATUS_LABELS,
    },
  };
};

/** The school dashboard: its key figures and what needs attention. */
const dashboard: SchoolView = async ({ schoolId }) => {
  const access = await pageAccess(schoolId);
  const [{ academicYear, term }, stats, nav] = await Promise.all([
    getAcademicContext(access.school.id),
    getDashboardStats(access.school.id),
    getFeatureNav(access),
  ]);
  const offered = (key: string) => !nav.hidden.includes(key as never);

  return {
    stats,
    academicYear,
    term,
    offered: FEATURES.filter((feature) => offered(feature.key)).map((feature) => feature.key),
    settings: nav.settings,
    attention: [
      offered("messaging") && stats.smsWallet <= 0 ? "no_sms" : null,
      !academicYear && nav.settings ? "no_year" : null,
    ].filter(Boolean),
  };
};

/** Students: the counts and the year's physical classes. */
const studentsOverview: SchoolView = async ({ schoolId }) => {
  const { school: row, role } = await pageAccess(schoolId, "students");
  const w = wordingFor(row);
  const [overview, classes, { academicYear }, academicYears, trades] = await Promise.all([
    getStudentOverview(row.id),
    listClassesWithCounts(row.id),
    getAcademicContext(row.id),
    listAcademicYears(row.id),
    w.isTvet ? listTradeOptions(row.id) : Promise.resolve(undefined),
  ]);

  return {
    overview,
    classes,
    academicYear,
    academicYears,
    trades,
    levels: levelsForSchool(row),
    canCreateClass: academicYears.length > 0,
    canOpenSettings: role !== SchoolRole.STAFF,
  };
};

/** The school-wide students list, filtered, sorted and paged as on the website. */
const studentsList: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "students");
  const query = rosterQuery(args);
  const [roster, suggestedNumber, canCall] = await Promise.all([
    getSchoolRoster(access.school.id, query),
    nextStudentNumber(access.school.id),
    isSeniorMember(access),
  ]);

  return {
    roster,
    suggestedNumber,
    canEdit: access.role !== SchoolRole.STAFF,
    canCall,
    canImport: access.role === "SYSTEM_MONITOR",
  };
};

/** One physical class: its roster, who may join it, and those expelled from it. */
const studentsClass: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "students");
  const physicalClass = await findClassInSchool(access.school.id, args.str("classId"));

  if (!physicalClass) {
    return null;
  }

  const w = wordingFor(access.school);
  const query = rosterQuery(args);
  const [roster, existingStudents, academicYears, expelled, disciplineOn, academicContext, canCall, trades] =
    await Promise.all([
      getClassRoster(access.school.id, physicalClass.id, query),
      listStudentsOutsideClass(access.school.id, physicalClass.id),
      listAcademicYears(access.school.id),
      listExpelledFromClass(access.school.id, physicalClass.id),
      canUseFeature(access, "discipline"),
      getAcademicContext(access.school.id),
      isSeniorMember(access),
      w.isTvet ? listTradeOptions(access.school.id) : Promise.resolve(undefined),
    ]);

  const currentYear = academicContext.academicYear?.isCurrent ? academicContext.academicYear : null;
  const filtersActive = Boolean(query.search || query.gender || query.status);

  return {
    physicalClass,
    roster,
    existingStudents,
    academicYears,
    trades,
    levels: levelsForSchool(access.school),
    expelled,
    full: !filtersActive && roster.total >= physicalClass.capacity,
    canEdit: access.role !== SchoolRole.STAFF,
    canCall,
    canDelete: access.role !== SchoolRole.STAFF && isDeletableYear(physicalClass.academicYear, currentYear),
    canImport: access.role === "SYSTEM_MONITOR",
    canUndoExpulsion: access.role !== SchoolRole.STAFF && disciplineOn,
  };
};

/** The student profile. */
const studentProfile: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "students");
  const profile = await getStudentProfile(access.school.id, args.str("studentId"));

  if (!profile) {
    return null;
  }

  const canEdit = access.role !== SchoolRole.STAFF;
  const [canCall, studiesOn, disciplineOn, permissionsOn] = await Promise.all([
    isSeniorMember(access),
    canUseFeature(access, "studies"),
    canUseFeature(access, "discipline"),
    canUseFeature(access, "permissions"),
  ]);
  const reportCardTerms =
    profile.currentEnrollment && studiesOn && (await canManageStudies(access))
      ? await listClassTerms(access.school.id, profile.currentEnrollment.class.academicYearId)
      : [];
  const parent1Phone = profile.student.parent1Phone?.trim() || null;

  return {
    ...profile,
    parent1Usable: parent1Phone !== null && normaliseRwandanPhone(parent1Phone) !== null,
    canEdit,
    canCall,
    canDelete: access.role === "SYSTEM_MONITOR",
    canUndoExpulsion: profile.student.status === StudentStatus.EXPELLED && canEdit && disciplineOn,
    reportCardTerms: reportCardTerms.map(({ id, name, isCurrent }) => ({ id, name, isCurrent })),
    links: { discipline: disciplineOn, studies: studiesOn && Boolean(profile.currentEnrollment), permissions: permissionsOn },
  };
};

export const STUDENT_VIEWS = {
  school,
  dashboard,
  "students.overview": studentsOverview,
  "students.list": studentsList,
  "students.class": studentsClass,
  "students.profile": studentProfile,
} satisfies Record<string, SchoolView>;
