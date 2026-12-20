/**
 * Data-layer checks for the Timetable's bell schedules (stage 1, 2026-12-06):
 * `BellSchedule`, `BellScheduleDay`, `BellScheduleBreak`.
 *
 * Runs against the real database on two schools and one user of its own: the
 * save `saveBellScheduleAction` makes (a schedule, its day plans and breaks,
 * replaced whole), read back and worked out with `slotsOf`; one schedule per
 * school, year and section, a TVET school's (no section) included, thanks to
 * NULLS NOT DISTINCT; one usual day per schedule; one break per period; the
 * composite (id, schoolId) keys refusing another school's rows; every CHECK;
 * the stale-save guard on `updatedAt`; RESTRICT on the user; and the cascades.
 *
 * And the class timetables (stage 2): `TimetableEntry` — one lesson per
 * period, the teacher-clash exclusion constraint (overlapping times only,
 * per academic year, lessons with no teacher left out), the composite keys
 * to the class (with its year), subject and teacher, every CHECK, the
 * one-statement retime a bell schedule change makes (two lessons swapping
 * times included), `Subject.periodsPerWeek`, the cascades and RESTRICT.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-timetable.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { dayEnd, formatMinute, slotsOf, type SchedulePlan } from "../lib/bell-schedule.ts";
import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { Prisma, PrismaClient } from "../lib/generated/prisma/client.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-timetable";
const EMAIL = "zz-verify-timetable@sms.invalid";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

/** The error's code, plus the violated index or constraint when named. */
async function rejected(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      // A unique index is named in `constraint`; a CHECK only in the message.
      const meta = error.meta as
        | {
            driverAdapterError?: {
              cause?: { constraint?: { index?: string }; originalMessage?: string };
            };
          }
        | undefined;
      const cause = meta?.driverAdapterError?.cause;
      const detail = cause?.constraint?.index ?? cause?.originalMessage ?? "";
      return detail ? `${error.code} ${detail}` : error.code;
    }
    return error instanceof Error ? error.message.split("\n").at(-1)!.slice(0, 160) : "error";
  }
}

const refusedBy = (result: string | null, name: string) => result !== null && result.includes(name);

async function withRetry<T>(work: () => Promise<T>, tries = 4): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_500 * attempt));
    }
  }
}

async function cleanup() {
  const schools = await withRetry(() =>
    prisma.school.findMany({ where: { slug: { startsWith: SLUG } }, select: { id: true } }),
  );
  const ids = schools.map((school) => school.id);

  // Schedules and lessons hold the user by RESTRICT: they go first (days and
  // breaks cascade), then the schools, then the user.
  await withRetry(() => prisma.timetableEntry.deleteMany({ where: { schoolId: { in: ids } } }));
  await withRetry(() => prisma.bellSchedule.deleteMany({ where: { schoolId: { in: ids } } }));
  await withRetry(() => prisma.school.deleteMany({ where: { id: { in: ids } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: EMAIL } }));
}

async function school(suffix: string, tvet = false) {
  const created = await prisma.school.create({
    data: {
      name: `[verify-timetable] ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      ...(tvet
        ? { category: "TVET" as const, type: null, hasNursery: false }
        : { type: "PRIMARY_AND_SECONDARY" as const, hasNursery: true }),
      residency: "DAY",
      location: "Test",
      studentNumberPrefix: `ZZT${suffix.toUpperCase()}`,
    },
  });
  const year = await prisma.academicYear.create({
    data: {
      schoolId: created.id,
      name: "2026-2027",
      startDate: new Date("2026-09-01T00:00:00Z"),
      endDate: new Date("2027-08-31T00:00:00Z"),
      isCurrent: true,
    },
  });

  return { ...created, yearId: year.id };
}

type Section = "NURSERY" | "PRIMARY" | "SECONDARY" | null;

/** The write `saveBellScheduleAction` makes, given what the editor saw. */
async function save(
  schoolId: string,
  academicYearId: string,
  section: Section,
  userId: string,
  plan: SchedulePlan,
  version: Date | null,
): Promise<"saved" | "changed-meanwhile"> {
  const where = { schoolId, academicYearId, section };
  const savedAt = new Date();

  try {
    await prisma.$transaction(async (tx) => {
      let scheduleId: string;

      if (version === null) {
        if (await tx.bellSchedule.findFirst({ where })) throw new Error("changed-meanwhile");
        scheduleId = (
          await tx.bellSchedule.create({
            data: {
              ...where,
              periodMinutes: plan.periodMinutes,
              teachingDays: plan.teachingDays,
              updatedById: userId,
              createdAt: savedAt,
              updatedAt: savedAt,
            },
          })
        ).id;
      } else {
        const updated = await tx.bellSchedule.updateMany({
          where: { ...where, updatedAt: version },
          data: {
            periodMinutes: plan.periodMinutes,
            teachingDays: plan.teachingDays,
            updatedById: userId,
            updatedAt: savedAt,
          },
        });
        if (updated.count !== 1) throw new Error("changed-meanwhile");
        scheduleId = (await tx.bellSchedule.findFirstOrThrow({ where })).id;
        await tx.bellScheduleDay.deleteMany({ where: { scheduleId, schoolId } });
      }

      for (const entry of [{ weekday: null, day: plan.usual }, ...plan.changedDays]) {
        const day = await tx.bellScheduleDay.create({
          data: {
            schoolId,
            scheduleId,
            weekday: entry.weekday,
            startMinute: entry.day.startMinute,
            periods: entry.day.periods,
          },
        });
        if (entry.day.breaks.length > 0) {
          await tx.bellScheduleBreak.createMany({
            data: entry.day.breaks.map((pause) => ({ schoolId, dayId: day.id, ...pause })),
          });
        }
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message === "changed-meanwhile") return "changed-meanwhile";
    throw error;
  }

  return "saved";
}

const PRIMARY_PLAN: SchedulePlan = {
  periodMinutes: 40,
  teachingDays: [1, 2, 3, 4, 5],
  usual: {
    startMinute: 7 * 60 + 30,
    periods: 8,
    breaks: [
      { name: "Morning break", afterPeriod: 3, minutes: 20 },
      { name: "Lunch", afterPeriod: 6, minutes: 60 },
    ],
  },
  changedDays: [{ weekday: 5, day: { startMinute: 7 * 60 + 30, periods: 5, breaks: [] } }],
};

const host = (() => {
  try {
    return new URL(process.env.DATABASE_URL!).hostname.split(".")[0];
  } catch {
    return "?";
  }
})();
console.log(`Database: ${host}`);

await cleanup();

try {
  const a = await school("a");
  const b = await school("b");
  const t = await school("t", true);
  const user = await prisma.user.create({
    data: { email: EMAIL, name: "Verify Timetable", passwordHash: "x" },
  });

  // -------------------------------------------------------------------------
  console.log("Saving a schedule");

  ok("a first save is made", (await save(a.id, a.yearId, "PRIMARY", user.id, PRIMARY_PLAN, null)) === "saved");

  const saved = await prisma.bellSchedule.findFirstOrThrow({
    where: { schoolId: a.id, section: "PRIMARY" },
    include: { days: { include: { breaks: { orderBy: { afterPeriod: "asc" } } } } },
  });
  const usual = saved.days.find((day) => day.weekday === null)!;
  const friday = saved.days.find((day) => day.weekday === 5)!;

  ok("it keeps the period length and teaching days", saved.periodMinutes === 40 && saved.teachingDays.join() === "1,2,3,4,5");
  ok("one usual day and one changed day", saved.days.length === 2 && Boolean(usual) && Boolean(friday));
  ok("the usual day's breaks, in order", usual.breaks.map((entry) => entry.name).join() === "Morning break,Lunch");
  ok("it records who saved it", saved.updatedById === user.id);
  ok(
    "the times are worked out from it: the usual day ends at 14:10",
    formatMinute(dayEnd(saved.periodMinutes, { ...usual, breaks: usual.breaks })) === "14:10",
  );
  ok(
    "and Friday, five periods with no break, at 10:50",
    formatMinute(slotsOf(saved.periodMinutes, { ...friday, breaks: friday.breaks }).at(-1)!.end) === "10:50",
  );

  // -------------------------------------------------------------------------
  console.log("Saving again, and two editors at once");

  const changed = { ...PRIMARY_PLAN, periodMinutes: 45, changedDays: [] };
  ok("a save from the current version goes through", (await save(a.id, a.yearId, "PRIMARY", user.id, changed, saved.updatedAt)) === "saved");

  const after = await prisma.bellSchedule.findFirstOrThrow({
    where: { id: saved.id },
    include: { days: true },
  });
  ok("it is the same row, changed", after.periodMinutes === 45);
  ok("the old day plans are replaced, not added to", after.days.length === 1 && after.days[0].weekday === null);
  ok("the old days' breaks went with them", (await prisma.bellScheduleBreak.count({ where: { dayId: friday.id } })) === 0);
  ok("updatedAt moved on", after.updatedAt.getTime() > saved.updatedAt.getTime());
  ok(
    "a save from the old version is refused",
    (await save(a.id, a.yearId, "PRIMARY", user.id, PRIMARY_PLAN, saved.updatedAt)) === "changed-meanwhile",
  );
  ok("and changed nothing", (await prisma.bellSchedule.findUniqueOrThrow({ where: { id: saved.id } })).periodMinutes === 45);
  ok(
    "a second 'first save' of the same section is refused",
    (await save(a.id, a.yearId, "PRIMARY", user.id, PRIMARY_PLAN, null)) === "changed-meanwhile",
  );

  // -------------------------------------------------------------------------
  console.log("One schedule per school, year and section");

  ok("another section of the same school is its own", (await save(a.id, a.yearId, "NURSERY", user.id, PRIMARY_PLAN, null)) === "saved");
  ok(
    "the same section twice is refused by the index",
    refusedBy(
      await rejected(() =>
        prisma.bellSchedule.create({
          data: { schoolId: a.id, academicYearId: a.yearId, section: "PRIMARY", teachingDays: [1], updatedById: user.id },
        }),
      ),
      "BellSchedule_schoolId_academicYearId_section_key",
    ),
  );
  ok("a TVET school's schedule has no section", (await save(t.id, t.yearId, null, user.id, PRIMARY_PLAN, null)) === "saved");
  ok(
    "and cannot have two: NULLS NOT DISTINCT",
    refusedBy(
      await rejected(() =>
        prisma.bellSchedule.create({
          data: { schoolId: t.id, academicYearId: t.yearId, section: null, teachingDays: [1], updatedById: user.id },
        }),
      ),
      "BellSchedule_schoolId_academicYearId_section_key",
    ),
  );

  const scheduleId = saved.id;
  ok(
    "one usual day per schedule (NULLS NOT DISTINCT)",
    refusedBy(
      await rejected(() =>
        prisma.bellScheduleDay.create({
          data: { schoolId: a.id, scheduleId, weekday: null, startMinute: 480, periods: 4 },
        }),
      ),
      "BellScheduleDay_scheduleId_weekday_key",
    ),
  );
  const monday = await prisma.bellScheduleDay.create({
    data: { schoolId: a.id, scheduleId, weekday: 1, startMinute: 480, periods: 4 },
  });
  ok(
    "and one row per changed weekday",
    refusedBy(
      await rejected(() =>
        prisma.bellScheduleDay.create({
          data: { schoolId: a.id, scheduleId, weekday: 1, startMinute: 480, periods: 4 },
        }),
      ),
      "BellScheduleDay_scheduleId_weekday_key",
    ),
  );
  await prisma.bellScheduleBreak.create({
    data: { schoolId: a.id, dayId: monday.id, name: "Break", afterPeriod: 2, minutes: 15 },
  });
  ok(
    "one break per period",
    refusedBy(
      await rejected(() =>
        prisma.bellScheduleBreak.create({
          data: { schoolId: a.id, dayId: monday.id, name: "Again", afterPeriod: 2, minutes: 15 },
        }),
      ),
      "BellScheduleBreak_dayId_afterPeriod_key",
    ),
  );

  // -------------------------------------------------------------------------
  console.log("School isolation");

  ok(
    "a schedule cannot use another school's academic year",
    refusedBy(
      await rejected(() =>
        prisma.bellSchedule.create({
          data: { schoolId: b.id, academicYearId: a.yearId, section: "PRIMARY", teachingDays: [1], updatedById: user.id },
        }),
      ),
      "P2003",
    ),
  );
  ok(
    "a day cannot join another school's schedule",
    refusedBy(
      await rejected(() =>
        prisma.bellScheduleDay.create({
          data: { schoolId: b.id, scheduleId, weekday: 2, startMinute: 480, periods: 4 },
        }),
      ),
      "P2003",
    ),
  );
  ok(
    "a break cannot join another school's day",
    refusedBy(
      await rejected(() =>
        prisma.bellScheduleBreak.create({
          data: { schoolId: b.id, dayId: monday.id, name: "Break", afterPeriod: 3, minutes: 15 },
        }),
      ),
      "P2003",
    ),
  );

  // -------------------------------------------------------------------------
  console.log("CHECKs");

  const schedule = (data: Partial<Prisma.BellScheduleUncheckedCreateInput>) =>
    rejected(() =>
      prisma.bellSchedule.create({
        data: {
          schoolId: b.id,
          academicYearId: b.yearId,
          section: "SECONDARY",
          teachingDays: [1, 2, 3, 4, 5],
          updatedById: user.id,
          ...data,
        },
      }).then((row) => prisma.bellSchedule.delete({ where: { id: row.id } })),
    );

  ok("a 14-minute period is refused", refusedBy(await schedule({ periodMinutes: 14 }), "BellSchedule_periodMinutes_range"));
  ok("a 121-minute period is refused", refusedBy(await schedule({ periodMinutes: 121 }), "BellSchedule_periodMinutes_range"));
  ok("15 and 120 minutes are kept", (await schedule({ periodMinutes: 15 })) === null && (await schedule({ periodMinutes: 120 })) === null);
  ok("no teaching day is refused", refusedBy(await schedule({ teachingDays: [] }), "BellSchedule_teachingDays_check"));
  ok("Sunday (0 or 7) is refused", refusedBy(await schedule({ teachingDays: [0] }), "BellSchedule_teachingDays_check") && refusedBy(await schedule({ teachingDays: [7] }), "BellSchedule_teachingDays_check"));
  ok("Saturday is kept", (await schedule({ teachingDays: [1, 6] })) === null);
  ok(
    "a NULL teaching-days array is refused",
    refusedBy(
      await rejected(() =>
        prisma.$executeRaw`INSERT INTO "BellSchedule" ("id", "schoolId", "academicYearId", "section", "teachingDays", "updatedById")
          VALUES ('zz-null-days', ${b.id}, ${b.yearId}, 'SECONDARY', NULL, ${user.id})`,
      ),
      "BellSchedule_teachingDays_check",
    ),
  );
  ok(
    "a NULL day inside the array is refused",
    refusedBy(
      await rejected(() =>
        prisma.$executeRaw`INSERT INTO "BellSchedule" ("id", "schoolId", "academicYearId", "section", "teachingDays", "updatedById")
          VALUES ('zz-null-day', ${b.id}, ${b.yearId}, 'SECONDARY', ARRAY[1, NULL]::integer[], ${user.id})`,
      ),
      "BellSchedule_teachingDays_check",
    ),
  );

  const day = (data: Partial<Prisma.BellScheduleDayUncheckedCreateInput>) =>
    rejected(() =>
      prisma.bellScheduleDay.create({
        data: { schoolId: a.id, scheduleId, weekday: 3, startMinute: 480, periods: 4, ...data },
      }).then((row) => prisma.bellScheduleDay.delete({ where: { id: row.id } })),
    );

  ok("weekday 0 and 7 are refused", refusedBy(await day({ weekday: 0 }), "BellScheduleDay_weekday_range") && refusedBy(await day({ weekday: 7 }), "BellScheduleDay_weekday_range"));
  ok("a start at 24:00 is refused", refusedBy(await day({ startMinute: 1440 }), "BellScheduleDay_startMinute_range"));
  ok("0 and 15 periods are refused", refusedBy(await day({ periods: 0 }), "BellScheduleDay_periods_range") && refusedBy(await day({ periods: 15 }), "BellScheduleDay_periods_range"));
  ok("1 and 14 periods are kept", (await day({ periods: 1 })) === null && (await day({ periods: 14 })) === null);

  const pause = (data: Partial<Prisma.BellScheduleBreakUncheckedCreateInput>) =>
    rejected(() =>
      prisma.bellScheduleBreak.create({
        data: { schoolId: a.id, dayId: monday.id, name: "Break", afterPeriod: 3, minutes: 15, ...data },
      }).then((row) => prisma.bellScheduleBreak.delete({ where: { id: row.id } })),
    );

  ok("a break after period 0 or 14 is refused", refusedBy(await pause({ afterPeriod: 0 }), "BellScheduleBreak_afterPeriod_range") && refusedBy(await pause({ afterPeriod: 14 }), "BellScheduleBreak_afterPeriod_range"));
  ok("a 4- or 181-minute break is refused", refusedBy(await pause({ minutes: 4 }), "BellScheduleBreak_minutes_range") && refusedBy(await pause({ minutes: 181 }), "BellScheduleBreak_minutes_range"));
  ok("a blank name is refused", refusedBy(await pause({ name: "   " }), "BellScheduleBreak_name_check"));
  ok("a 41-character name is refused", refusedBy(await pause({ name: "x".repeat(41) }), "BellScheduleBreak_name_check"));
  ok("a 40-character name is kept", (await pause({ name: "x".repeat(40) })) === null);

  // -------------------------------------------------------------------------
  // Stage 2: class timetables (TimetableEntry), on school B, which lives on.
  console.log("Class timetables: placing lessons");

  const nextYear = await prisma.academicYear.create({
    data: {
      schoolId: b.id,
      name: "2027-2028",
      startDate: new Date("2027-09-01T00:00:00Z"),
      endDate: new Date("2028-08-31T00:00:00Z"),
      isCurrent: false,
    },
  });
  const classIn = (name: string, academicYearId: string) =>
    prisma.physicalClass.create({
      data: { schoolId: b.id, academicYearId, name, level: "Senior 1", section: "SECONDARY", capacity: 40 },
    });
  const s1a = await classIn("S1 A", b.yearId);
  const s1b = await classIn("S1 B", b.yearId);
  const s1later = await classIn("S1 A", nextYear.id);
  const subjectIn = (schoolId: string, name: string) =>
    prisma.subject.create({ data: { schoolId, level: "Senior 1", name, maxMarks: 100, section: "SECONDARY" } });
  const maths = await subjectIn(b.id, "Mathematics");
  const english = await subjectIn(b.id, "English");
  const otherSchoolSubject = await subjectIn(a.id, "Mathematics");
  const teacherIn = (schoolId: string, number: string) =>
    prisma.staffMember.create({
      data: {
        schoolId,
        staffNumber: `ZZT-${number}`,
        name: `Teacher ${number}`,
        gender: "FEMALE",
        position: "TEACHER",
        employmentType: "FULL_TIME",
        hireDate: new Date("2020-01-01T00:00:00Z"),
      },
    });
  const teacher = await teacherIn(b.id, "1");
  const otherTeacher = await teacherIn(b.id, "2");
  const otherSchoolTeacher = await teacherIn(a.id, "3");

  type Lesson = Partial<Prisma.TimetableEntryUncheckedCreateInput>;
  const lesson = (data: Lesson = {}) =>
    prisma.timetableEntry.create({
      data: {
        schoolId: b.id,
        academicYearId: b.yearId,
        classId: s1a.id,
        weekday: 1,
        period: 1,
        startMinute: 450,
        endMinute: 500,
        subjectId: maths.id,
        staffMemberId: teacher.id,
        staffSchoolId: b.id,
        createdById: user.id,
        updatedById: user.id,
        ...data,
      },
    });
  /** Refused, by the named constraint, however the driver reports it (as the action's `violates`). */
  const violated = async (data: Lesson, name: string) => {
    try {
      const row = await lesson(data);
      await prisma.timetableEntry.delete({ where: { id: row.id } });
      return false;
    } catch (error) {
      const meta = error instanceof Prisma.PrismaClientKnownRequestError ? JSON.stringify(error.meta ?? {}) : "";
      return (error instanceof Error && error.message.includes(name)) || meta.includes(name);
    }
  };
  const kept = async (data: Lesson) => {
    const row = await lesson(data);
    await prisma.timetableEntry.delete({ where: { id: row.id } });
    return true;
  };

  const first = await lesson();
  ok("a lesson is placed, with its teacher", first.staffMemberId === teacher.id);
  ok(
    "a period holds one lesson",
    await violated({ subjectId: english.id, staffMemberId: null, staffSchoolId: null }, "TimetableEntry_classId_weekday_period_key"),
  );
  ok("a lesson needs no teacher", await kept({ period: 2, startMinute: 500, endMinute: 550, staffMemberId: null, staffSchoolId: null }));

  console.log("Class timetables: one teacher, one place at a time");

  ok(
    "the same teacher in another class at an overlapping time is refused",
    await violated({ classId: s1b.id, startMinute: 480, endMinute: 530 }, "TimetableEntry_no_teacher_clash"),
  );
  ok("…at the very same time too", await violated({ classId: s1b.id }, "TimetableEntry_no_teacher_clash"));
  ok("a lesson starting as theirs ends is kept", await kept({ classId: s1b.id, period: 2, startMinute: 500, endMinute: 550 }));
  ok("the same time on another day is kept", await kept({ classId: s1b.id, weekday: 2 }));
  ok("another teacher at the same time is kept", await kept({ classId: s1b.id, staffMemberId: otherTeacher.id }));
  ok("no teacher at the same time is kept", await kept({ classId: s1b.id, staffMemberId: null, staffSchoolId: null }));
  ok(
    "the same time in another academic year is kept",
    await kept({ classId: s1later.id, academicYearId: nextYear.id }),
  );

  console.log("Class timetables: school isolation and CHECKs");

  ok("a lesson cannot claim another year than its class's", await violated({ academicYearId: nextYear.id, period: 3 }, "TimetableEntry_classId_academicYearId_schoolId_fkey"));
  ok("…nor another school's class", await violated({ schoolId: a.id, academicYearId: a.yearId, subjectId: otherSchoolSubject.id, staffSchoolId: a.id, staffMemberId: otherSchoolTeacher.id, period: 3 }, "TimetableEntry_classId_academicYearId_schoolId_fkey"));
  ok("…nor another school's subject", await violated({ subjectId: otherSchoolSubject.id, period: 3 }, "TimetableEntry_subjectId_schoolId_fkey"));
  ok("…nor another school's teacher", await violated({ staffMemberId: otherSchoolTeacher.id, period: 3 }, "TimetableEntry_staffMemberId_staffSchoolId_fkey"));
  ok("…even with that school's id beside it", await violated({ staffMemberId: otherSchoolTeacher.id, staffSchoolId: a.id, period: 3 }, "TimetableEntry_staff_same_school"));
  ok("a teacher without the school copy is refused", await violated({ staffSchoolId: null, period: 3 }, "TimetableEntry_staff_pair"));
  ok("the school copy without a teacher is refused", await violated({ staffMemberId: null, period: 3 }, "TimetableEntry_staff_pair"));
  ok("weekday 0 and 7 are refused", (await violated({ weekday: 0 }, "TimetableEntry_weekday_range")) && (await violated({ weekday: 7 }, "TimetableEntry_weekday_range")));
  ok("period 0 and 15 are refused", (await violated({ period: 0 }, "TimetableEntry_period_range")) && (await violated({ period: 15 }, "TimetableEntry_period_range")));
  ok("Saturday's period 14 is kept", await kept({ weekday: 6, period: 14, startMinute: 900, endMinute: 950 }));
  ok(
    "an end before the start, an empty lesson and one past midnight are refused",
    (await violated({ period: 3, startMinute: 500, endMinute: 450 }, "TimetableEntry_time_range")) &&
      (await violated({ period: 3, startMinute: 500, endMinute: 500 }, "TimetableEntry_time_range")) &&
      (await violated({ period: 3, startMinute: 1400, endMinute: 1441 }, "TimetableEntry_time_range")),
  );

  const subjectTarget = async (periodsPerWeek: number) => {
    try {
      await prisma.subject.update({ where: { id: english.id }, data: { periodsPerWeek } });
      return "kept";
    } catch (error) {
      return error instanceof Error && error.message.includes("Subject_periodsPerWeek_range") ? "refused" : "other";
    }
  };
  ok("a subject's 0 or 41 periods a week is refused", (await subjectTarget(0)) === "refused" && (await subjectTarget(41)) === "refused");
  ok("1 and 40 are kept", (await subjectTarget(1)) === "kept" && (await subjectTarget(40)) === "kept");

  console.log("Class timetables: a bell schedule's change moves its lessons");

  // The action's one-statement retime: UPDATE … FROM unnest().
  const retimeAll = (moves: { id: string; start: number; end: number }[]) =>
    prisma.$executeRaw`
      UPDATE "TimetableEntry" AS e
      SET "startMinute" = v.s, "endMinute" = v.e, "updatedAt" = ${new Date()}, "updatedById" = ${user.id}
      FROM unnest(
        ${moves.map((move) => move.id)}::text[],
        ${moves.map((move) => move.start)}::int[],
        ${moves.map((move) => move.end)}::int[]
      ) AS v(id, s, e)
      WHERE e."id" = v.id AND e."schoolId" = ${b.id}`;

  const early = await lesson({ weekday: 3, period: 1, startMinute: 450, endMinute: 500 });
  const late = await lesson({ classId: s1b.id, weekday: 3, period: 2, startMinute: 500, endMinute: 550 });
  ok("two lessons' times are swapped in one statement", (await retimeAll([
    { id: early.id, start: 500, end: 550 },
    { id: late.id, start: 450, end: 500 },
  ])) === 2);
  const swapped = await prisma.timetableEntry.findMany({ where: { id: { in: [early.id, late.id] } }, orderBy: { startMinute: "asc" } });
  ok("…judged on where they end up, not row by row", swapped.map((row) => row.id).join() === `${late.id},${early.id}`);

  let clashRefused = false;
  try {
    await retimeAll([{ id: early.id, start: 460, end: 510 }]);
  } catch (error) {
    clashRefused = error instanceof Error && error.message.includes("TimetableEntry_no_teacher_clash");
  }
  ok("a retime that would double-book the teacher is refused", clashRefused);
  ok(
    "…and moved nothing",
    (await prisma.timetableEntry.findUniqueOrThrow({ where: { id: early.id } })).startMinute === 500,
  );

  console.log("Class timetables: cascades and RESTRICT");

  const lessonFor = (staffMemberId: string) => prisma.timetableEntry.count({ where: { staffMemberId } });
  await lesson({ classId: s1b.id, weekday: 4, staffMemberId: otherTeacher.id });
  await prisma.staffMember.delete({ where: { id: otherTeacher.id } });
  ok(
    "deleting a teacher deletes their lessons, not the class's others",
    (await lessonFor(otherTeacher.id)) === 0 && (await prisma.timetableEntry.count({ where: { id: late.id } })) === 1,
  );

  const byTeacher = await lessonFor(teacher.id);
  await prisma.staffMember.delete({ where: { id: teacher.id } });
  ok("deleting a teacher deletes their lessons", byTeacher > 0 && (await lessonFor(teacher.id)) === 0);

  await lesson({ weekday: 5, staffMemberId: null, staffSchoolId: null, subjectId: english.id });
  await prisma.subject.delete({ where: { id: english.id } });
  ok("deleting a subject deletes its lessons", (await prisma.timetableEntry.count({ where: { subjectId: english.id } })) === 0);

  await lesson({ weekday: 5, staffMemberId: null, staffSchoolId: null });
  await prisma.physicalClass.delete({ where: { id: s1a.id } });
  ok("deleting a class deletes its lessons", (await prisma.timetableEntry.count({ where: { classId: s1a.id } })) === 0);

  await lesson({ classId: s1b.id, weekday: 5, staffMemberId: null, staffSchoolId: null });
  ok("the user who placed a lesson cannot be deleted", refusedBy(await rejected(() => prisma.user.delete({ where: { id: user.id } })), "P2003"));

  // -------------------------------------------------------------------------
  console.log("RESTRICT and cascades");

  ok("the user who saved a schedule cannot be deleted", refusedBy(await rejected(() => prisma.user.delete({ where: { id: user.id } })), "P2003"));

  await prisma.bellScheduleDay.delete({ where: { id: monday.id } });
  ok("deleting a day deletes its breaks", (await prisma.bellScheduleBreak.count({ where: { dayId: monday.id } })) === 0);

  await prisma.academicYear.delete({ where: { id: t.yearId } });
  ok("deleting an academic year deletes its schedules", (await prisma.bellSchedule.count({ where: { schoolId: t.id } })) === 0);

  const aDays = await prisma.bellScheduleDay.count({ where: { schoolId: a.id } });
  ok("school A has day plans before it goes", aDays > 0);
  await prisma.school.delete({ where: { id: a.id } });
  ok(
    "deleting a school deletes its schedules, days and breaks",
    (await prisma.bellSchedule.count({ where: { schoolId: a.id } })) === 0 &&
      (await prisma.bellScheduleDay.count({ where: { schoolId: a.id } })) === 0 &&
      (await prisma.bellScheduleBreak.count({ where: { schoolId: a.id } })) === 0,
  );
} finally {
  await cleanup();
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
