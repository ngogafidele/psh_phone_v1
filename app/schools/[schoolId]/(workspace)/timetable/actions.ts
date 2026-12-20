"use server";

import { revalidatePath } from "next/cache";

import { getFeatureAccess } from "@/lib/authz";
import { scheduleSectionFromKey, WEEKDAYS, type SchedulePlan } from "@/lib/bell-schedule";
import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { classModulesWhere } from "@/lib/modules";
import { Prisma } from "@/lib/generated/prisma/client";
import { isUniqueViolation } from "@/lib/prisma-errors";
import { getAcademicContext } from "@/lib/queries/academic";
import { canManageStudies } from "@/lib/queries/staff";
import { planOf, SCHEDULE_INCLUDE } from "@/lib/queries/timetable";
import { canTeachSubjects } from "@/lib/staff";
import { wordingFor, type Wording } from "@/lib/wording";
import { bellScheduleSchema, lessonSchema, problemsByPath } from "@/lib/schemas/timetable";
import {
  describeSlot,
  findClash,
  lessonsKey,
  levelsOfSection,
  periodTime,
  retime,
  scheduleSectionForLevel,
} from "@/lib/timetable";

/**
 * Mutations for the Timetable feature: a section's bell schedule (stage 1)
 * and a class's lessons (stage 2, 2026-12-06).
 *
 * The DOS, administrators and System Monitors (`canManageStudies`, the same
 * people who manage subjects; decided with the user). The school comes from
 * `getFeatureAccess`; a section from the URL key checked against the school's
 * classification; a class, subject or teacher id from the form is looked up
 * inside the school; the academic year is the school's current one. Only the
 * current year's timetables change.
 */

const GENERIC_DENIAL = "You do not have access to this school.";
const MANAGERS_ONLY =
  "Only a school administrator or the Director of Studies can change the timetable.";
const CHANGED_MEANWHILE =
  "Someone else saved this bell schedule after you opened it. Reload the page to see their version, then make your changes again.";
const LESSON_CHANGED =
  "Someone else changed this period after you opened the timetable. Reload the page and try again.";
const CLASH_REFUSED = (w: Wording) =>
  `That would put a teacher in two ${w.classes} at the same time. Reload the timetable and check the teacher's other lessons.`;

class ChangedMeanwhile extends Error {}
class Refused extends Error {}

/** True for a violation of the named CHECK or exclusion constraint, wherever the adapter put its name. */
function violates(error: unknown, constraint: string) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return error instanceof Error && error.message.includes(constraint);
  }

  return JSON.stringify(error.meta ?? {}).includes(constraint) || error.message.includes(constraint);
}

async function managerAccess(schoolId: string) {
  const access = await getFeatureAccess(schoolId, "timetable");

  if (!access) {
    return { ok: false as const, error: GENERIC_DENIAL };
  }

  if (!(await canManageStudies(access))) {
    return { ok: false as const, error: MANAGERS_ONLY };
  }

  return { ok: true as const, access };
}

function revalidateTimetable(schoolId: string) {
  revalidatePath(`/schools/${schoolId}/timetable`, "layout");
}

const dayName = (weekday: number) => WEEKDAYS.find((entry) => entry.value === weekday)?.label ?? "";

// ---------------------------------------------------------------------------
// The bell schedule
// ---------------------------------------------------------------------------

export type SaveBellScheduleResult =
  | { ok: true; version: string; moved: number; removed: number }
  | {
      ok: false;
      error: string;
      problems?: Record<string, string>;
      /** The change removes lessons: shown to the editor, who sends `key` back to go ahead. */
      confirm?: { key: string; count: number; examples: string[] };
    };

/**
 * Saves a section's whole schedule: its period length and teaching days, and
 * its day plans (the usual day and each day that runs differently) with their
 * breaks, which replace the ones saved before. All in one transaction.
 *
 * `version` is the `updatedAt` the editor's page was drawn from (null for a
 * schedule not saved yet). The save goes through only if the row still has
 * it, so two people editing at once cannot silently overwrite each other; the
 * update also locks the row, so two saves — or a lesson being placed — cannot
 * interleave with it.
 *
 * Lessons already placed under the schedule (stage 2) move to their periods'
 * new times. A lesson whose day or period no longer exists is removed, but
 * only when the editor has seen the list and sent back its `confirmKey`; and
 * a change that would put a teacher in two classes at once is refused, naming
 * them.
 */
export async function saveBellScheduleAction(
  schoolId: string,
  sectionKey: string,
  version: string | null,
  input: unknown,
  confirmKey: string | null = null,
): Promise<SaveBellScheduleResult> {
  const gate = await managerAccess(schoolId);
  if (!gate.ok) return gate;

  const { school, user } = gate.access;
  const w = wordingFor(school);
  const target = scheduleSectionFromKey(sectionKey, school);

  if (!target) {
    return { ok: false, error: "This school does not have that section." };
  }

  const parsed = bellScheduleSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      problems: problemsByPath(parsed.error),
    };
  }

  const { academicYear } = await getAcademicContext(school.id);

  if (!academicYear) {
    return { ok: false, error: "This school has no academic year yet, so it has no bell schedule." };
  }

  const teachingDays = [...new Set(parsed.data.teachingDays)].sort((a, b) => a - b);
  // A changed day that is no longer a teaching day is simply not kept.
  const plan: SchedulePlan = {
    ...parsed.data,
    teachingDays,
    changedDays: parsed.data.changedDays.filter((entry) => teachingDays.includes(entry.weekday)),
  };
  const days = [{ weekday: null, day: plan.usual }, ...plan.changedDays];
  const where = { schoolId: school.id, academicYearId: academicYear.id, section: target.section };
  const levels = levelsOfSection(target.section);
  const lessonWhere = {
    schoolId: school.id,
    academicYearId: academicYear.id,
    ...(levels ? { class: { level: { in: levels } } } : {}),
  };

  // What the new schedule does to the lessons placed under it.
  const [lessons, bookings] = await Promise.all([
    prisma.timetableEntry.findMany({
      where: lessonWhere,
      select: {
        id: true,
        weekday: true,
        period: true,
        startMinute: true,
        endMinute: true,
        staffMemberId: true,
        class: { select: { name: true } },
        subject: { select: { name: true } },
      },
      orderBy: [{ weekday: "asc" }, { period: "asc" }],
    }),
    prisma.timetableEntry.findMany({
      where: { schoolId: school.id, academicYearId: academicYear.id, staffMemberId: { not: null } },
      select: {
        id: true,
        staffMemberId: true,
        weekday: true,
        startMinute: true,
        endMinute: true,
        class: { select: { name: true } },
        staffMember: { select: { name: true } },
      },
    }),
  ]);
  const { kept, removed } = retime(lessons, plan);
  const removedKey = lessonsKey(removed.map((lesson) => lesson.id));

  if (removed.length > 0 && confirmKey !== removedKey) {
    return {
      ok: false,
      error: "This change removes lessons from the timetable.",
      confirm: {
        key: removedKey,
        count: removed.length,
        examples: removed
          .slice(0, 8)
          .map((lesson) => `${lesson.class.name}: ${lesson.subject.name}, ${dayName(lesson.weekday)} period ${lesson.period}`),
      },
    };
  }

  // Every teacher's week as it would be: this section's lessons at their new
  // times, the rest as they are.
  const moved = new Map(kept.map((lesson) => [lesson.id, lesson]));
  const gone = new Set(removed.map((lesson) => lesson.id));
  const clash = findClash(
    bookings
      .filter((booking) => !gone.has(booking.id))
      .map((booking) => {
        const lesson = moved.get(booking.id);
        return {
          ...booking,
          staffMemberId: booking.staffMemberId!,
          startMinute: lesson ? lesson.newStart : booking.startMinute,
          endMinute: lesson ? lesson.newEnd : booking.endMinute,
        };
      }),
  );

  if (clash) {
    const [first, second] = clash;
    return {
      ok: false,
      error: `This change would put ${first.staffMember?.name ?? "a teacher"} in two ${w.classes} at once: ${first.class.name} (${describeSlot(first.weekday, first.startMinute, first.endMinute)}) and ${second.class.name} (${describeSlot(second.weekday, second.startMinute, second.endMinute)}). Change one of their lessons first.`,
    };
  }

  const savedAt = new Date();
  const changed = kept.filter((lesson) => lesson.moved);

  try {
    await prisma.$transaction(async (tx) => {
      let scheduleId: string;

      if (version === null) {
        const existing = await tx.bellSchedule.findFirst({ where, select: { id: true } });

        if (existing) {
          throw new ChangedMeanwhile();
        }

        const created = await tx.bellSchedule.create({
          data: {
            ...where,
            periodMinutes: plan.periodMinutes,
            teachingDays,
            updatedById: user.id,
            createdAt: savedAt,
            updatedAt: savedAt,
          },
          select: { id: true },
        });
        scheduleId = created.id;
      } else {
        const seen = new Date(version);

        if (Number.isNaN(seen.getTime())) {
          throw new ChangedMeanwhile();
        }

        const updated = await tx.bellSchedule.updateMany({
          where: { ...where, updatedAt: seen },
          data: {
            periodMinutes: plan.periodMinutes,
            teachingDays,
            updatedById: user.id,
            updatedAt: savedAt,
          },
        });

        if (updated.count !== 1) {
          throw new ChangedMeanwhile();
        }

        const row = await tx.bellSchedule.findFirstOrThrow({ where, select: { id: true } });
        scheduleId = row.id;

        // The breaks go with their days (CASCADE).
        await tx.bellScheduleDay.deleteMany({ where: { scheduleId, schoolId: school.id } });
      }

      for (const entry of days) {
        const day = await tx.bellScheduleDay.create({
          data: {
            schoolId: school.id,
            scheduleId,
            weekday: entry.weekday,
            startMinute: entry.day.startMinute,
            periods: entry.day.periods,
          },
          select: { id: true },
        });

        if (entry.day.breaks.length > 0) {
          await tx.bellScheduleBreak.createMany({
            data: entry.day.breaks.map((pause) => ({
              schoolId: school.id,
              dayId: day.id,
              name: pause.name,
              afterPeriod: pause.afterPeriod,
              minutes: pause.minutes,
            })),
          });
        }
      }

      // The schedule row is locked now, so no lesson can be placed under it
      // meanwhile; the lessons must still be the ones the editor confirmed.
      const now = await tx.timetableEntry.findMany({
        where: lessonWhere,
        select: { id: true, weekday: true, period: true, startMinute: true, endMinute: true },
      });
      const fresh = retime(now, plan);

      if (lessonsKey(fresh.removed.map((lesson) => lesson.id)) !== removedKey) {
        throw new ChangedMeanwhile();
      }

      if (fresh.removed.length > 0) {
        await tx.timetableEntry.deleteMany({
          where: { schoolId: school.id, id: { in: fresh.removed.map((lesson) => lesson.id) } },
        });
      }

      const toMove = fresh.kept.filter((lesson) => lesson.moved);

      if (toMove.length > 0) {
        // One statement for every lesson, whatever their number (round trips
        // are slow here). The clash constraint is checked at its end, on where
        // the lessons land (DEFERRABLE INITIALLY IMMEDIATE).
        await tx.$executeRaw`
          UPDATE "TimetableEntry" AS e
          SET "startMinute" = v.s, "endMinute" = v.e, "updatedAt" = ${savedAt}, "updatedById" = ${user.id}
          FROM unnest(
            ${toMove.map((lesson) => lesson.id)}::text[],
            ${toMove.map((lesson) => lesson.newStart)}::int[],
            ${toMove.map((lesson) => lesson.newEnd)}::int[]
          ) AS v(id, s, e)
          WHERE e."id" = v.id AND e."schoolId" = ${school.id}`;
      }
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    if (
      error instanceof ChangedMeanwhile ||
      isUniqueViolation(error, "BellSchedule_schoolId_academicYearId_section_key")
    ) {
      return { ok: false, error: CHANGED_MEANWHILE };
    }

    if (violates(error, "TimetableEntry_no_teacher_clash")) {
      return { ok: false, error: CLASH_REFUSED(w) };
    }

    throw error;
  }

  revalidateTimetable(school.id);

  return { ok: true, version: savedAt.toISOString(), moved: changed.length, removed: removed.length };
}

// ---------------------------------------------------------------------------
// Lessons
// ---------------------------------------------------------------------------

export type LessonResult = { ok: true } | { ok: false; error: string };

/** The class, if it is this school's and in its current academic year. */
async function editableClass(schoolId: string, classId: string, w: Wording) {
  const [found, { academicYear }] = await Promise.all([
    prisma.physicalClass.findFirst({
      where: { id: classId, schoolId },
      select: { id: true, name: true, level: true, tradeId: true, academicYearId: true },
    }),
    getAcademicContext(schoolId),
  ]);

  if (!found) {
    return { ok: false as const, error: `That ${w.class} does not belong to this school.` };
  }

  if (found.academicYearId !== academicYear?.id) {
    return { ok: false as const, error: "Only this academic year's timetables can be changed." };
  }

  return { ok: true as const, found };
}

/**
 * Puts a subject, and optionally its teacher, in one period of a class's
 * week, or changes the lesson already there.
 *
 * The period must exist on that day in the class's bell schedule, which also
 * gives the lesson its times; the subject must be at the class's level and
 * offered (or already the lesson's); the teacher must be this school's
 * teaching staff in post (or already the lesson's). The schedule row is held
 * (FOR SHARE) so it cannot change underneath. A teacher already teaching
 * then is refused by name; the database refuses it too
 * (TimetableEntry_no_teacher_clash), should two people book them at once.
 */
export async function saveLessonAction(
  schoolId: string,
  classId: string,
  input: unknown,
): Promise<LessonResult> {
  const gate = await managerAccess(schoolId);
  if (!gate.ok) return gate;

  const { school, user } = gate.access;
  const w = wordingFor(school);
  const parsed = lessonSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the lesson." };
  }

  const { weekday, period, subjectId, staffMemberId, version } = parsed.data;
  const classGate = await editableClass(school.id, classId, w);
  if (!classGate.ok) return classGate;

  const { found } = classGate;
  const section = scheduleSectionForLevel(found.level, school);

  if (!section) {
    return { ok: false, error: `No bell schedule covers this ${w.class}'s ${w.level}.` };
  }

  const [existing, subject, teacher] = await Promise.all([
    prisma.timetableEntry.findFirst({
      where: { schoolId: school.id, classId: found.id, weekday, period },
      select: { id: true, subjectId: true, staffMemberId: true, updatedAt: true },
    }),
    prisma.subject.findFirst({
      where: { id: subjectId, ...classModulesWhere(school.id, found) },
      select: { id: true, isActive: true },
    }),
    staffMemberId
      ? prisma.staffMember.findFirst({
          where: { id: staffMemberId, schoolId: school.id },
          select: { id: true, name: true, position: true, status: true, deletedAt: true },
        })
      : null,
  ]);

  if (!subject || (!subject.isActive && existing?.subjectId !== subject.id)) {
    return { ok: false, error: `Choose ${w.aSubject} this ${w.class} takes.` };
  }

  if (
    staffMemberId &&
    (!teacher ||
      (existing?.staffMemberId !== teacher.id && (teacher.deletedAt !== null || !canTeachSubjects(teacher))))
  ) {
    return { ok: false, error: "Choose a teacher from this school's teaching staff." };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const schedule = await tx.bellSchedule.findFirst({
        where: { schoolId: school.id, academicYearId: found.academicYearId, section: section.section },
        include: SCHEDULE_INCLUDE,
      });

      if (!schedule) {
        throw new Refused(`Set the ${section.label} bell schedule first: it decides when each period falls.`);
      }

      // Held until commit: a bell schedule save, which updates this row,
      // waits for the lesson, and the lesson's times stay true.
      await tx.$queryRaw`SELECT 1 FROM "BellSchedule" WHERE "id" = ${schedule.id} FOR SHARE`;

      const time = periodTime(planOf(schedule), weekday, period);

      if (!time) {
        throw new Refused(`${found.name} has no period ${period} on ${dayName(weekday)}.`);
      }

      const current = await tx.timetableEntry.findFirst({
        where: { schoolId: school.id, classId: found.id, weekday, period },
        select: { id: true, updatedAt: true },
      });

      if (
        (version === null && current) ||
        (version !== null && (!current || current.updatedAt.toISOString() !== version))
      ) {
        throw new Refused(LESSON_CHANGED);
      }

      if (teacher) {
        const busy = await tx.timetableEntry.findFirst({
          where: {
            schoolId: school.id,
            academicYearId: found.academicYearId,
            staffMemberId: teacher.id,
            weekday,
            startMinute: { lt: time.end },
            endMinute: { gt: time.start },
            ...(current ? { id: { not: current.id } } : {}),
          },
          select: { startMinute: true, endMinute: true, class: { select: { name: true } } },
        });

        if (busy) {
          throw new Refused(
            `${teacher.name} already teaches ${busy.class.name} then (${describeSlot(weekday, busy.startMinute, busy.endMinute)}).`,
          );
        }
      }

      const data = {
        subjectId: subject.id,
        staffMemberId: teacher?.id ?? null,
        staffSchoolId: teacher ? school.id : null,
        startMinute: time.start,
        endMinute: time.end,
        updatedById: user.id,
        updatedAt: new Date(),
      };

      if (current) {
        const updated = await tx.timetableEntry.updateMany({
          where: { id: current.id, schoolId: school.id, updatedAt: current.updatedAt },
          data,
        });

        if (updated.count !== 1) {
          throw new Refused(LESSON_CHANGED);
        }
      } else {
        await tx.timetableEntry.create({
          data: {
            ...data,
            schoolId: school.id,
            academicYearId: found.academicYearId,
            classId: found.id,
            weekday,
            period,
            createdById: user.id,
            createdAt: data.updatedAt,
          },
        });
      }
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    if (error instanceof Refused) {
      return { ok: false, error: error.message };
    }

    if (isUniqueViolation(error, "TimetableEntry_classId_weekday_period_key")) {
      return { ok: false, error: LESSON_CHANGED };
    }

    if (violates(error, "TimetableEntry_no_teacher_clash")) {
      return { ok: false, error: CLASH_REFUSED(w) };
    }

    throw error;
  }

  revalidateTimetable(school.id);

  return { ok: true };
}

/**
 * Empties one period of a class's week. Only the lesson the editor saw
 * (`version`): one changed meanwhile is left alone.
 */
export async function removeLessonAction(
  schoolId: string,
  classId: string,
  weekday: number,
  period: number,
  version: string,
): Promise<LessonResult> {
  const gate = await managerAccess(schoolId);
  if (!gate.ok) return gate;

  const { school } = gate.access;
  const classGate = await editableClass(school.id, classId, wordingFor(school));
  if (!classGate.ok) return classGate;

  const seen = new Date(version);

  if (!Number.isInteger(weekday) || !Number.isInteger(period) || Number.isNaN(seen.getTime())) {
    return { ok: false, error: LESSON_CHANGED };
  }

  const removed = await prisma.timetableEntry.deleteMany({
    where: { schoolId: school.id, classId: classGate.found.id, weekday, period, updatedAt: seen },
  });

  if (removed.count !== 1) {
    return { ok: false, error: LESSON_CHANGED };
  }

  revalidateTimetable(school.id);

  return { ok: true };
}
