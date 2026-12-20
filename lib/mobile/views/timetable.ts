import "server-only";

import {
  BREAK_MINUTES_MAX,
  BREAK_MINUTES_MIN,
  BREAK_NAME_MAX,
  BREAKS_MAX,
  DAY_EARLIEST,
  DAY_LATEST,
  PERIOD_MINUTES_MAX,
  PERIOD_MINUTES_MIN,
  PERIODS_MAX,
  PERIODS_MIN,
  scheduleSectionFromKey,
  WEEKDAYS,
  weekPatterns,
} from "@/lib/bell-schedule";
import { StaffStatus } from "@/lib/generated/prisma/enums";
import type { SchoolView } from "@/lib/mobile/registry";
import { canManageStudies, findOwnStaffMember } from "@/lib/queries/staff";
import {
  COVER_DAYS,
  getBellSchedules,
  getClassTimetable,
  getLeaveCover,
  getTeacherLeave,
  getTeacherTimetable,
  listTimetableClasses,
  listTimetableTeachers,
} from "@/lib/queries/timetable";
import { weekGrid, weeklyMinutes } from "@/lib/timetable";

import { pageAccess } from "./common";

/** Timetable: each section's bell schedule, the classes and teachers, and lessons needing cover. */
const overview: SchoolView = async ({ schoolId }) => {
  const access = await pageAccess(schoolId, "timetable");
  const { school } = access;
  const [{ academicYear, sections }, canEdit, own] = await Promise.all([
    getBellSchedules(school),
    canManageStudies(access),
    findOwnStaffMember(school.id, access.user.id),
  ]);
  const [classes, teachers, cover] = academicYear
    ? await Promise.all([
        listTimetableClasses(school, academicYear.id),
        listTimetableTeachers(school.id, academicYear.id),
        canEdit ? getLeaveCover(school.id, academicYear.id) : null,
      ])
    : [[], [], null];

  return {
    academicYear,
    sections: sections.map((section) => ({
      ...section,
      patterns: section.saved ? weekPatterns(section.saved.plan) : [],
    })),
    classes,
    teachers,
    cover,
    coverDays: COVER_DAYS,
    canEdit,
    canEditBellSchedule: access.isMonitor || canEdit,
    ownStaffMemberId: own ? (teachers.find((teacher) => teacher.id === own.id)?.id ?? null) : null,
  };
};

/** A section's bell schedule, for its editor. */
const bellSchedule: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "timetable");
  const target = scheduleSectionFromKey(args.str("section"), access.school);

  if (!target || !(access.isMonitor || (await canManageStudies(access)))) {
    return null;
  }

  const { academicYear, sections } = await getBellSchedules(access.school);

  return {
    academicYear,
    section: sections.find((candidate) => candidate.key === target.key) ?? null,
    sectionCount: sections.length,
    limits: {
      periodMinutes: [PERIOD_MINUTES_MIN, PERIOD_MINUTES_MAX],
      periods: [PERIODS_MIN, PERIODS_MAX],
      breakMinutes: [BREAK_MINUTES_MIN, BREAK_MINUTES_MAX],
      breaksMax: BREAKS_MAX,
      breakNameMax: BREAK_NAME_MAX,
      day: [DAY_EARLIEST, DAY_LATEST],
    },
    weekdays: WEEKDAYS,
  };
};

/** One class's week, and what its editor needs. */
const classTimetable: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "timetable");
  const [data, manages] = await Promise.all([
    getClassTimetable(access.school, args.str("classId")),
    canManageStudies(access),
  ]);

  if (!data) {
    return null;
  }

  return {
    ...data,
    grid: data.plan ? weekGrid(data.plan) : null,
    canEdit: manages && data.isCurrentYear && data.plan !== null,
  };
};

/** One teacher's week, and their leave for those who may see it. */
const teacherTimetable: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "timetable");
  const [data, manages, own] = await Promise.all([
    getTeacherTimetable(access.school.id, args.str("staffMemberId")),
    canManageStudies(access),
    findOwnStaffMember(access.school.id, access.user.id),
  ]);

  if (!data) {
    return null;
  }

  const isSelf = own?.id === data.teacher.id;

  return {
    ...data,
    isSelf,
    weeklyMinutes: weeklyMinutes(data.lessons),
    leave: manages || isSelf ? await getTeacherLeave(access.school.id, data.teacher.id, data.lessons) : [],
    seesLeave: manages || isSelf,
    onLeaveStatus: StaffStatus.ON_LEAVE,
  };
};

export const TIMETABLE_VIEWS = {
  "timetable.overview": overview,
  "timetable.bellSchedule": bellSchedule,
  "timetable.class": classTimetable,
  "timetable.teacher": teacherTimetable,
} satisfies Record<string, SchoolView>;
