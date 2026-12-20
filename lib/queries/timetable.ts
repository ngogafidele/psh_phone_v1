import "server-only";

import {
  defaultSchedule,
  scheduleSections,
  type DayPlan,
  type SchedulePlan,
  type ScheduleSection,
} from "@/lib/bell-schedule";
import { prisma } from "@/lib/db";
import { classModulesWhere, classTeachersWhere, teacherForTrade } from "@/lib/modules";
import { positionLabelsFor } from "@/lib/format";
import type { School } from "@/lib/generated/prisma/client";
import { LeaveStatus, SchoolSection, StaffStatus } from "@/lib/generated/prisma/enums";
import { getAcademicContext } from "@/lib/queries/academic";
import { getPositionLabels } from "@/lib/queries/staff";
import { TEACHING_POSITIONS } from "@/lib/staff";
import { levelOrder } from "@/lib/studies";
import { wordingFor } from "@/lib/wording";
import {
  addDays,
  earlierOf,
  isoWeekday,
  kigaliToday,
  laterOf,
  lessonsBetween,
  scheduleSectionForLevel,
  weeklyMinutes,
} from "@/lib/timetable";

/**
 * The bell schedules a school's Timetable pages show (stage 1, 2026-12-06):
 * one per section it runs (`scheduleSections`), for the current academic year
 * from `getAcademicContext`, never a year from the URL.
 *
 * A section with nothing saved yet still has a plan to start from: its own
 * schedule from the previous year, else another section's this year, else the
 * app's default (`defaultSchedule`). Nothing is written until someone saves.
 */

export const SCHEDULE_INCLUDE = {
  days: {
    include: { breaks: { orderBy: { afterPeriod: "asc" as const } } },
  },
  updatedBy: { select: { name: true } },
};

type ScheduleRow = Awaited<ReturnType<typeof loadSchedules>>[number];

function loadSchedules(schoolId: string, academicYearId: string) {
  return prisma.bellSchedule.findMany({
    where: { schoolId, academicYearId },
    include: SCHEDULE_INCLUDE,
  });
}

function dayPlanOf(row: ScheduleRow["days"][number]): DayPlan {
  return {
    startMinute: row.startMinute,
    periods: row.periods,
    breaks: row.breaks.map((entry) => ({
      name: entry.name,
      afterPeriod: entry.afterPeriod,
      minutes: entry.minutes,
    })),
  };
}

/** A saved schedule as a plan. A schedule with no usual day falls back to the default's. */
export function planOf(row: ScheduleRow): SchedulePlan {
  const usual = row.days.find((day) => day.weekday === null);

  return {
    periodMinutes: row.periodMinutes,
    teachingDays: [...row.teachingDays].sort((a, b) => a - b),
    usual: usual ? dayPlanOf(usual) : defaultSchedule().usual,
    changedDays: row.days
      .filter((day) => day.weekday !== null)
      .sort((a, b) => a.weekday! - b.weekday!)
      .map((day) => ({ weekday: day.weekday!, day: dayPlanOf(day) })),
  };
}

export type SectionSchedule = ScheduleSection & {
  /** The saved schedule; null until the section's first save this year. */
  saved: {
    plan: SchedulePlan;
    /** `updatedAt` as an ISO string: what a save must still find (stale check). */
    version: string;
    updatedAt: Date;
    updatedByName: string;
  } | null;
  /** What the edit form starts from when nothing is saved. */
  starting: SchedulePlan;
  startingFrom: "last-year" | "other-section" | "default";
};

export type BellSchedules = {
  academicYear: { id: string; name: string } | null;
  sections: SectionSchedule[];
};

export async function getBellSchedules(
  school: Pick<School, "id" | "category" | "type" | "hasNursery">,
): Promise<BellSchedules> {
  const sections = scheduleSections(school);
  const { academicYear } = await getAcademicContext(school.id);

  if (!academicYear) {
    return {
      academicYear: null,
      sections: sections.map((entry) => ({
        ...entry,
        saved: null,
        starting: defaultSchedule(),
        startingFrom: "default",
      })),
    };
  }

  const [current, previousYear] = await Promise.all([
    loadSchedules(school.id, academicYear.id),
    prisma.academicYear.findFirst({
      where: { schoolId: school.id, startDate: { lt: academicYear.startDate } },
      orderBy: { startDate: "desc" },
      select: { id: true },
    }),
  ]);
  const previous = previousYear ? await loadSchedules(school.id, previousYear.id) : [];

  const firstSaved = sections
    .map((entry) => current.find((row) => row.section === entry.section))
    .find((row) => row !== undefined);

  return {
    academicYear: { id: academicYear.id, name: academicYear.name },
    sections: sections.map((entry): SectionSchedule => {
      const row = current.find((candidate) => candidate.section === entry.section);

      if (row) {
        const plan = planOf(row);

        return {
          ...entry,
          saved: {
            plan,
            version: row.updatedAt.toISOString(),
            updatedAt: row.updatedAt,
            updatedByName: row.updatedBy.name,
          },
          starting: plan,
          startingFrom: "default",
        };
      }

      const lastYear = previous.find((candidate) => candidate.section === entry.section);

      if (lastYear) {
        return { ...entry, saved: null, starting: planOf(lastYear), startingFrom: "last-year" };
      }

      if (firstSaved) {
        return { ...entry, saved: null, starting: planOf(firstSaved), startingFrom: "other-section" };
      }

      return { ...entry, saved: null, starting: defaultSchedule(), startingFrom: "default" };
    }),
  };
}

// ---------------------------------------------------------------------------
// Class timetables (stage 2)
// ---------------------------------------------------------------------------

/** A schedule's plan for one section and year, and the row's id; null if none is saved. */
export async function findSchedule(
  schoolId: string,
  academicYearId: string,
  section: SchoolSection | null,
) {
  const row = await prisma.bellSchedule.findFirst({
    where: { schoolId, academicYearId, section },
    include: SCHEDULE_INCLUDE,
  });

  return row ? { id: row.id, plan: planOf(row) } : null;
}

export type TimetableClass = {
  id: string;
  name: string;
  level: string;
  lessons: number;
};

/** A year's classes in level order, each with how many lessons it has placed. */
export async function listTimetableClasses(
  school: Pick<School, "id" | "category" | "type" | "hasNursery">,
  academicYearId: string,
): Promise<TimetableClass[]> {
  const classes = await prisma.physicalClass.findMany({
    where: { schoolId: school.id, academicYearId },
    select: { id: true, name: true, level: true, _count: { select: { timetableEntries: true } } },
  });
  const inLevelOrder = levelOrder(school);

  return classes
    .map((entry) => ({ id: entry.id, name: entry.name, level: entry.level, lessons: entry._count.timetableEntries }))
    .sort((a, b) => inLevelOrder(a.level, b.level) || a.name.localeCompare(b.name));
}

export type TimetableLesson = {
  id: string;
  weekday: number;
  period: number;
  startMinute: number;
  endMinute: number;
  /** `updatedAt` as an ISO string: what an edit must still find. */
  version: string;
  subject: { id: string; name: string; code: string | null; isActive: boolean };
  teacher: { id: string; name: string; left: boolean; onLeave: boolean } | null;
};

export type TimetableSubject = {
  id: string;
  name: string;
  code: string | null;
  isActive: boolean;
  periodsPerWeek: number | null;
  /** Its teacher for this class's level and trade this year (`SubjectTeacher`), suggested first. */
  levelTeacherId: string | null;
};

export type TimetableTeacher = {
  id: string;
  name: string;
  position: string;
  /** Still choosable for a new lesson: teaching staff in post, not deleted. */
  eligible: boolean;
};

/** Another class's lesson with a teacher, so the dialog can say who is busy when. */
export type TeacherBooking = {
  staffMemberId: string;
  weekday: number;
  startMinute: number;
  endMinute: number;
  className: string;
};

export type ClassTimetable = {
  class: { id: string; name: string; level: string; academicYearId: string; academicYearName: string };
  /** Only the current academic year's classes can be changed. */
  isCurrentYear: boolean;
  section: ScheduleSection | null;
  plan: SchedulePlan | null;
  lessons: TimetableLesson[];
  subjects: TimetableSubject[];
  teachers: TimetableTeacher[];
  /** Staff posted to this class for a subject this year (`StaffAssignment`), by subject id. */
  postsBySubject: Record<string, string[]>;
  bookings: TeacherBooking[];
};

/**
 * Everything a class's timetable page needs, or null when the class is not
 * this school's: its section's bell schedule for the class's own year, its
 * lessons, the subjects of its level (active ones, plus any switched off that
 * a lesson still uses), the teachers that can be chosen, and the other
 * classes' lessons that year, so busy teachers can be marked.
 */
export async function getClassTimetable(
  school: Pick<School, "id" | "category" | "type" | "hasNursery">,
  classId: string,
): Promise<ClassTimetable | null> {
  const found = await prisma.physicalClass.findFirst({
    where: { id: classId, schoolId: school.id },
    select: {
      id: true,
      name: true,
      level: true,
      tradeId: true,
      academicYearId: true,
      academicYear: { select: { name: true } },
    },
  });

  if (!found) {
    return null;
  }

  const section = scheduleSectionForLevel(found.level, school);
  const { academicYear } = await getAcademicContext(school.id);

  const [schedule, lessons, subjects, staff, posts, bookings] = await Promise.all([
    section ? findSchedule(school.id, found.academicYearId, section.section) : null,
    prisma.timetableEntry.findMany({
      where: { schoolId: school.id, classId: found.id },
      orderBy: [{ weekday: "asc" }, { period: "asc" }],
      include: {
        subject: { select: { id: true, name: true, code: true, isActive: true } },
        staffMember: { select: { id: true, name: true, deletedAt: true, status: true } },
      },
    }),
    prisma.subject.findMany({
      where: {
        ...classModulesWhere(school.id, found),
        OR: [{ isActive: true }, { lessons: { some: { classId: found.id } } }],
      },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        code: true,
        isActive: true,
        periodsPerWeek: true,
        teachers: {
          where: {
            isActive: true,
            academicYearId: found.academicYearId,
            staffMember: { deletedAt: null },
            ...classTeachersWhere(found),
          },
          select: { tradeId: true, staffMemberId: true },
        },
      },
    }),
    prisma.staffMember.findMany({
      where: {
        schoolId: school.id,
        OR: [
          {
            deletedAt: null,
            position: { in: [...TEACHING_POSITIONS] },
            status: { in: [StaffStatus.ACTIVE, StaffStatus.ON_LEAVE] },
          },
          { lessons: { some: { classId: found.id } } },
        ],
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, position: true, status: true, deletedAt: true },
    }),
    prisma.staffAssignment.findMany({
      where: {
        schoolId: school.id,
        classId: found.id,
        academicYearId: found.academicYearId,
        isActive: true,
        subjectId: { not: null },
        staffMember: { deletedAt: null },
      },
      select: { subjectId: true, staffMemberId: true },
    }),
    prisma.timetableEntry.findMany({
      where: {
        schoolId: school.id,
        academicYearId: found.academicYearId,
        classId: { not: found.id },
        staffMemberId: { not: null },
      },
      select: {
        staffMemberId: true,
        weekday: true,
        startMinute: true,
        endMinute: true,
        class: { select: { name: true } },
      },
    }),
  ]);

  const awayToday = await onLeaveToday(
    school.id,
    lessons.flatMap((lesson) => (lesson.staffMember ? [lesson.staffMember.id] : [])),
  );
  const postsBySubject: Record<string, string[]> = {};
  for (const post of posts) {
    (postsBySubject[post.subjectId!] ??= []).push(post.staffMemberId);
  }

  return {
    class: {
      id: found.id,
      name: found.name,
      level: found.level,
      academicYearId: found.academicYearId,
      academicYearName: found.academicYear.name,
    },
    isCurrentYear: academicYear?.id === found.academicYearId,
    section,
    plan: schedule?.plan ?? null,
    lessons: lessons.map((lesson) => ({
      id: lesson.id,
      weekday: lesson.weekday,
      period: lesson.period,
      startMinute: lesson.startMinute,
      endMinute: lesson.endMinute,
      version: lesson.updatedAt.toISOString(),
      subject: lesson.subject,
      teacher: lesson.staffMember
        ? {
            id: lesson.staffMember.id,
            name: lesson.staffMember.name,
            left: lesson.staffMember.deletedAt !== null,
            onLeave:
              lesson.staffMember.status === StaffStatus.ON_LEAVE || awayToday.has(lesson.staffMember.id),
          }
        : null,
    })),
    subjects: subjects.map((subject) => ({
      id: subject.id,
      name: subject.name,
      code: subject.code,
      isActive: subject.isActive,
      periodsPerWeek: subject.periodsPerWeek,
      levelTeacherId: teacherForTrade(subject.teachers, found.tradeId)?.staffMemberId ?? null,
    })),
    teachers: staff.map((member) => ({
      id: member.id,
      name: member.name,
      position: positionLabelsFor(wordingFor(school))[member.position],
      eligible:
        member.deletedAt === null &&
        TEACHING_POSITIONS.includes(member.position) &&
        (member.status === StaffStatus.ACTIVE || member.status === StaffStatus.ON_LEAVE),
    })),
    postsBySubject,
    bookings: bookings.map((booking) => ({
      staffMemberId: booking.staffMemberId!,
      weekday: booking.weekday,
      startMinute: booking.startMinute,
      endMinute: booking.endMinute,
      className: booking.class.name,
    })),
  };
}

// ---------------------------------------------------------------------------
// Teacher timetables, leave and downloads (stage 3, 2026-12-06)
// ---------------------------------------------------------------------------

/**
 * Of these staff, those away today on approved leave. Leave dates are
 * UTC-midnight dates (`toUtcDate`), compared with Kigali's today.
 */
export async function onLeaveToday(schoolId: string, staffMemberIds: string[]) {
  if (staffMemberIds.length === 0) {
    return new Set<string>();
  }

  const today = kigaliToday();
  const rows = await prisma.staffLeaveRequest.findMany({
    where: {
      schoolId,
      staffMemberId: { in: [...new Set(staffMemberIds)] },
      status: LeaveStatus.APPROVED,
      startDate: { lte: today },
      endDate: { gte: today },
    },
    select: { staffMemberId: true },
  });

  return new Set(rows.map((row) => row.staffMemberId));
}

export type TimetableTeacherEntry = {
  id: string;
  name: string;
  position: string;
  lessons: number;
  minutes: number;
};

/**
 * The teachers a year's Timetable lists: teaching staff in post, and anyone
 * else who holds a lesson that year (not deleted). In name order.
 */
export async function listTimetableTeachers(
  schoolId: string,
  academicYearId: string,
): Promise<TimetableTeacherEntry[]> {
  const labels = await getPositionLabels(schoolId);
  const staff = await prisma.staffMember.findMany({
    where: {
      schoolId,
      deletedAt: null,
      OR: [
        {
          position: { in: [...TEACHING_POSITIONS] },
          status: { in: [StaffStatus.ACTIVE, StaffStatus.ON_LEAVE] },
        },
        { lessons: { some: { academicYearId } } },
      ],
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      position: true,
      lessons: { where: { academicYearId }, select: { startMinute: true, endMinute: true } },
    },
  });

  return staff.map((member) => ({
    id: member.id,
    name: member.name,
    position: labels[member.position],
    lessons: member.lessons.length,
    minutes: weeklyMinutes(member.lessons),
  }));
}

export type TeacherLesson = {
  id: string;
  weekday: number;
  period: number;
  startMinute: number;
  endMinute: number;
  classId: string;
  className: string;
  subjectName: string;
};

export type TeacherLeave = { id: string; startDate: Date; endDate: Date; lessons: number };

export type TeacherTimetable = {
  teacher: { id: string; name: string; position: string; status: StaffStatus; userId: string | null };
  academicYear: { id: string; name: string } | null;
  lessons: TeacherLesson[];
};

const TEACHER_LESSON_SELECT = {
  id: true,
  weekday: true,
  period: true,
  startMinute: true,
  endMinute: true,
  class: { select: { id: true, name: true } },
  subject: { select: { name: true } },
} as const;

type TeacherLessonRow = {
  id: string;
  weekday: number;
  period: number;
  startMinute: number;
  endMinute: number;
  class: { id: string; name: string };
  subject: { name: string };
};

function teacherLesson(row: TeacherLessonRow): TeacherLesson {
  return {
    id: row.id,
    weekday: row.weekday,
    period: row.period,
    startMinute: row.startMinute,
    endMinute: row.endMinute,
    classId: row.class.id,
    className: row.class.name,
    subjectName: row.subject.name,
  };
}

/**
 * A teacher's lessons in the current academic year, by day and time; null
 * when the staff member is not this school's or has been deleted.
 */
export async function getTeacherTimetable(
  schoolId: string,
  staffMemberId: string,
): Promise<TeacherTimetable | null> {
  const [member, { academicYear }, labels] = await Promise.all([
    prisma.staffMember.findFirst({
      where: { id: staffMemberId, schoolId, deletedAt: null },
      select: { id: true, name: true, position: true, status: true, userId: true },
    }),
    getAcademicContext(schoolId),
    getPositionLabels(schoolId),
  ]);

  if (!member) {
    return null;
  }

  const lessons = academicYear
    ? await prisma.timetableEntry.findMany({
        where: { schoolId, staffMemberId: member.id, academicYearId: academicYear.id },
        orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
        select: TEACHER_LESSON_SELECT,
      })
    : [];

  return {
    teacher: { ...member, position: labels[member.position] },
    academicYear: academicYear ? { id: academicYear.id, name: academicYear.name } : null,
    lessons: lessons.map(teacherLesson),
  };
}

/**
 * A teacher's approved leave from today on, each with the lessons it takes
 * them away from (from today, to its end). For the teacher themself and
 * those who arrange cover; never the leave's type or reason.
 */
export async function getTeacherLeave(
  schoolId: string,
  staffMemberId: string,
  lessons: { weekday: number }[],
): Promise<TeacherLeave[]> {
  const today = kigaliToday();
  const rows = await prisma.staffLeaveRequest.findMany({
    where: { schoolId, staffMemberId, status: LeaveStatus.APPROVED, endDate: { gte: today } },
    orderBy: { startDate: "asc" },
    select: { id: true, startDate: true, endDate: true },
  });

  return rows.map((row) => ({
    ...row,
    lessons: lessonsBetween(lessons, laterOf(row.startDate, today), row.endDate),
  }));
}

/** How far ahead the Timetable page looks for leave that needs cover. */
export const COVER_DAYS = 14;

export type LeaveCover = {
  /** Today's lessons whose teacher is away, by time. */
  today: {
    id: string;
    startMinute: number;
    endMinute: number;
    classId: string;
    className: string;
    subjectName: string;
    teacher: { id: string; name: string };
  }[];
  /** Approved leave in the next `COVER_DAYS` days, and staff marked On leave with no dates. */
  coming: {
    key: string;
    teacher: { id: string; name: string };
    /** Null for a staff member marked On leave without an approved request. */
    startDate: Date | null;
    endDate: Date | null;
    /** Lessons missed within the window, or a week's lessons when there are no dates. */
    lessons: number;
    awayToday: boolean;
  }[];
};

/**
 * What the Timetable page warns about, for the DOS, administrators and
 * monitors: teachers away on approved leave (or marked On leave) who hold
 * lessons this year, the lessons they miss in the next two weeks, and today's
 * lessons that need someone else.
 */
export async function getLeaveCover(schoolId: string, academicYearId: string): Promise<LeaveCover> {
  const today = kigaliToday();
  const until = addDays(today, COVER_DAYS - 1);

  const [leave, marked] = await Promise.all([
    prisma.staffLeaveRequest.findMany({
      where: {
        schoolId,
        status: LeaveStatus.APPROVED,
        startDate: { lte: until },
        endDate: { gte: today },
        staffMember: { deletedAt: null, lessons: { some: { academicYearId } } },
      },
      orderBy: [{ startDate: "asc" }],
      select: { id: true, startDate: true, endDate: true, staffMemberId: true },
    }),
    prisma.staffMember.findMany({
      where: {
        schoolId,
        deletedAt: null,
        status: StaffStatus.ON_LEAVE,
        lessons: { some: { academicYearId } },
      },
      select: { id: true },
    }),
  ]);

  const ids = [...new Set([...leave.map((row) => row.staffMemberId), ...marked.map((row) => row.id)])];

  if (ids.length === 0) {
    return { today: [], coming: [] };
  }

  const lessons = await prisma.timetableEntry.findMany({
    where: { schoolId, academicYearId, staffMemberId: { in: ids } },
    orderBy: [{ startMinute: "asc" }],
    select: {
      ...TEACHER_LESSON_SELECT,
      staffMember: { select: { id: true, name: true } },
    },
  });

  const byTeacher = new Map<string, typeof lessons>();
  const names = new Map<string, string>();
  for (const lesson of lessons) {
    const teacher = lesson.staffMember!;
    names.set(teacher.id, teacher.name);
    byTeacher.set(teacher.id, [...(byTeacher.get(teacher.id) ?? []), lesson]);
  }

  const awayToday = new Set([
    ...marked.map((row) => row.id),
    ...leave
      .filter((row) => row.startDate.getTime() <= today.getTime())
      .map((row) => row.staffMemberId),
  ]);
  const weekday = isoWeekday(today);

  const coming: LeaveCover["coming"] = [
    ...leave.map((row) => ({
      key: row.id,
      teacher: { id: row.staffMemberId, name: names.get(row.staffMemberId) ?? "" },
      startDate: row.startDate,
      endDate: row.endDate,
      lessons: lessonsBetween(
        byTeacher.get(row.staffMemberId) ?? [],
        laterOf(row.startDate, today),
        earlierOf(row.endDate, until),
      ),
      awayToday: row.startDate.getTime() <= today.getTime(),
    })),
    // Marked On leave on their record, with no approved leave in the window.
    ...marked
      .filter((row) => !leave.some((entry) => entry.staffMemberId === row.id))
      .map((row) => ({
        key: `status-${row.id}`,
        teacher: { id: row.id, name: names.get(row.id) ?? "" },
        startDate: null,
        endDate: null,
        lessons: byTeacher.get(row.id)?.length ?? 0,
        awayToday: true,
      })),
  ].filter((entry) => entry.lessons > 0);

  return {
    today: lessons
      .filter((lesson) => lesson.weekday === weekday && awayToday.has(lesson.staffMember!.id))
      .map((lesson) => ({
        id: lesson.id,
        startMinute: lesson.startMinute,
        endMinute: lesson.endMinute,
        classId: lesson.class.id,
        className: lesson.class.name,
        subjectName: lesson.subject.name,
        teacher: { id: lesson.staffMember!.id, name: lesson.staffMember!.name },
      })),
    coming,
  };
}

/**
 * Every class of the current year with its section's bell schedule and its
 * lessons, in level order, for the all-classes download. Classes with no
 * schedule to lay them out on are left out.
 */
export async function getYearClassTimetables(
  school: Pick<School, "id" | "category" | "type" | "hasNursery">,
) {
  const { academicYear } = await getAcademicContext(school.id);

  if (!academicYear) {
    return { academicYear: null, classes: [] };
  }

  const [classes, schedules, lessons] = await Promise.all([
    prisma.physicalClass.findMany({
      where: { schoolId: school.id, academicYearId: academicYear.id },
      select: { id: true, name: true, level: true },
    }),
    loadSchedules(school.id, academicYear.id),
    prisma.timetableEntry.findMany({
      where: { schoolId: school.id, academicYearId: academicYear.id },
      select: {
        classId: true,
        weekday: true,
        period: true,
        subject: { select: { name: true } },
        staffMember: { select: { name: true } },
      },
    }),
  ]);

  const inLevelOrder = levelOrder(school);

  return {
    academicYear: { id: academicYear.id, name: academicYear.name },
    classes: classes
      .sort((a, b) => inLevelOrder(a.level, b.level) || a.name.localeCompare(b.name))
      .flatMap((entry) => {
        const section = scheduleSectionForLevel(entry.level, school);
        const schedule = section ? schedules.find((row) => row.section === section.section) : undefined;

        if (!schedule) {
          return [];
        }

        return [
          {
            ...entry,
            plan: planOf(schedule),
            lessons: lessons
              .filter((lesson) => lesson.classId === entry.id)
              .map((lesson) => ({
                weekday: lesson.weekday,
                period: lesson.period,
                subject: lesson.subject,
                teacher: lesson.staffMember,
              })),
          },
        ];
      }),
  };
}

/** Every teacher with a lesson this year and their lessons, for the all-teachers download. */
export async function getYearTeacherTimetables(schoolId: string) {
  const { academicYear } = await getAcademicContext(schoolId);

  if (!academicYear) {
    return { academicYear: null, teachers: [] };
  }

  const labels = await getPositionLabels(schoolId);
  const staff = await prisma.staffMember.findMany({
    where: { schoolId, deletedAt: null, lessons: { some: { academicYearId: academicYear.id } } },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      position: true,
      lessons: { where: { academicYearId: academicYear.id }, select: TEACHER_LESSON_SELECT },
    },
  });

  return {
    academicYear: { id: academicYear.id, name: academicYear.name },
    teachers: staff.map((member) => ({
      id: member.id,
      name: member.name,
      position: labels[member.position],
      lessons: member.lessons.map(teacherLesson),
    })),
  };
}
