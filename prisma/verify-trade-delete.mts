/**
 * Data-layer checks for deleting a trade (2026-12-11, lib/trade-delete.ts; no
 * migration). Runs the exact code the action runs.
 *
 * Deleting asks first, always, with the counts; it acts only on the trade's
 * name (case and outer spaces aside) and those same counts, and asks again if
 * they moved. It deletes the trade with its own modules and their mark sheets,
 * marks, re-assessments, teaching posts, teachers and lessons; it keeps the
 * levels that had it (without a trade), their learners, the shared modules and
 * their marks, the school's other trades, and the users who recorded the
 * marks. Another school's trade is not found.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-trade-delete.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { ModuleKind, ResidencyType, SchoolCategory } from "../lib/generated/prisma/enums.ts";
import { deleteTrade, tradeImpactKey } from "../lib/trade-delete.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-trade-delete";
const USER_EMAIL = "zz-verify-trade-delete@sms.demo";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

async function withRetry<T>(work: () => Promise<T>, tries = 5): Promise<T> {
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
  const ids = (await prisma.school.findMany({ where: { slug: { startsWith: SLUG } }, select: { id: true } })).map(
    (school) => school.id,
  );
  const schools = { where: { schoolId: { in: ids } } };
  // RESTRICT from Subject and from the user: these go before the schools.
  await withRetry(() => prisma.staffAssignment.deleteMany(schools));
  await withRetry(() => prisma.subjectTeacher.deleteMany(schools));
  await withRetry(() => prisma.markSheet.deleteMany(schools));
  await withRetry(() => prisma.moduleReassessment.deleteMany(schools));
  await withRetry(() => prisma.timetableEntry.deleteMany(schools));
  await withRetry(() => prisma.school.deleteMany({ where: { slug: { startsWith: SLUG } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: USER_EMAIL } }));
}

async function tvetSchool(suffix: string) {
  const school = await prisma.school.create({
    data: {
      name: `[verify-trade-delete] ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      category: SchoolCategory.TVET,
      type: null,
      hasNursery: false,
      residency: ResidencyType.DAY,
      location: "Test",
      studentNumberPrefix: `ZZD${suffix.toUpperCase()}`,
    },
  });
  const year = await prisma.academicYear.create({
    data: {
      schoolId: school.id,
      name: "2026-2027",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2027-08-31"),
      isCurrent: true,
    },
  });
  const term = await prisma.term.create({
    data: {
      schoolId: school.id,
      academicYearId: year.id,
      name: "Term 1",
      sequence: 1,
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-18"),
    },
  });
  return { school, year, term };
}

await cleanup();

try {
  const user = await prisma.user.create({
    data: { email: USER_EMAIL, name: "ZZ Verify DOS", passwordHash: "unusable" },
  });

  const a = await tvetSchool("a");
  const b = await tvetSchool("b");
  const schoolId = a.school.id;

  const tradeIn = (inSchool: string, name: string, code: string | null) =>
    prisma.trade.create({ data: { schoolId: inSchool, name, sector: "Test", code } });
  const swd = await tradeIn(schoolId, "Software Development", "SWD");
  const elt = await tradeIn(schoolId, "Electrical Technology", null);
  const othersSwd = await tradeIn(b.school.id, "Software Development", "SWD");

  const moduleOf = (inSchool: string, level: string, name: string, tradeId: string | null, kind: ModuleKind) =>
    prisma.subject.create({
      data: {
        schoolId: inSchool,
        level,
        name,
        tradeId,
        tradeSchoolId: tradeId ? inSchool : null,
        kind,
        credits: 5,
        maxMarks: 50,
      },
    });
  const english = await moduleOf(schoolId, "Level 4", "English", null, ModuleKind.COMPLEMENTARY);
  const web = await moduleOf(schoolId, "Level 4", "Develop a website", swd.id, ModuleKind.SPECIFIC);
  const l5maths = await moduleOf(schoolId, "Level 5", "Mathematics", swd.id, ModuleKind.GENERAL);
  const wiring = await moduleOf(schoolId, "Level 4", "Install wiring", elt.id, ModuleKind.SPECIFIC);
  const othersWeb = await moduleOf(b.school.id, "Level 4", "Develop a website", othersSwd.id, ModuleKind.SPECIFIC);

  const level = await prisma.physicalClass.create({
    data: {
      schoolId,
      academicYearId: a.year.id,
      name: "Level 4 SWD",
      level: "Level 4",
      capacity: 40,
      tradeId: swd.id,
      tradeSchoolId: schoolId,
    },
  });
  const student = await prisma.student.create({
    data: { schoolId, studentNumber: "ZZDA20260001", name: "ZZ Verify Learner", admissionDate: new Date("2026-09-01") },
  });
  const teacher = await prisma.staffMember.create({
    data: {
      schoolId,
      staffNumber: "ZZD-STF-0001",
      name: "ZZ Verify Trainer",
      gender: "FEMALE",
      position: "TEACHER",
      employmentType: "FULL_TIME",
      hireDate: new Date("2020-01-01T00:00:00Z"),
    },
  });

  /** A sheet with one test and the learner's mark on it. */
  async function markedSheet(subjectId: string) {
    const sheet = await prisma.markSheet.create({
      data: {
        schoolId,
        classId: level.id,
        subjectId,
        termId: a.term.id,
        maxMarks: 50,
        catPercent: 50,
        createdById: user.id,
      },
    });
    const test = await prisma.assessment.create({
      data: { schoolId, sheetId: sheet.id, kind: "CAT", title: "CAT 1", maxScore: 20, createdById: user.id },
    });
    await prisma.mark.create({
      data: { schoolId, assessmentId: test.id, studentId: student.id, score: 15, recordedById: user.id, updatedById: user.id },
    });
    return { sheet, test };
  }
  const webSheet = await markedSheet(web.id);
  const englishSheet = await markedSheet(english.id);

  await prisma.moduleReassessment.create({
    data: { schoolId, classId: level.id, subjectId: web.id, studentId: student.id, percent: 72, recordedById: user.id, updatedById: user.id },
  });
  await prisma.subjectTeacher.create({
    data: { schoolId, subjectId: web.id, staffMemberId: teacher.id, academicYearId: a.year.id, assignedById: user.id },
  });
  // The trade's own teacher of a shared module goes with it; the module's stays.
  await prisma.subjectTeacher.create({
    data: {
      schoolId,
      subjectId: english.id,
      staffMemberId: teacher.id,
      academicYearId: a.year.id,
      tradeId: swd.id,
      tradeSchoolId: schoolId,
      assignedById: user.id,
    },
  });
  const everyTradeTeacher = await prisma.subjectTeacher.create({
    data: { schoolId, subjectId: english.id, staffMemberId: teacher.id, academicYearId: a.year.id, assignedById: user.id },
  });
  await prisma.staffAssignment.create({
    data: {
      schoolId,
      staffMemberId: teacher.id,
      classId: level.id,
      academicYearId: a.year.id,
      subjectId: web.id,
      subjectSchoolId: schoolId,
    },
  });
  const lessonOf = (subjectId: string, period: number) =>
    prisma.timetableEntry.create({
      data: {
        schoolId,
        academicYearId: a.year.id,
        classId: level.id,
        weekday: 1,
        period,
        startMinute: 450 + (period - 1) * 50,
        endMinute: 500 + (period - 1) * 50,
        subjectId,
        createdById: user.id,
        updatedById: user.id,
      },
    });
  await lessonOf(web.id, 1);
  const englishLesson = await lessonOf(english.id, 2);

  // -------------------------------------------------------------------------
  console.log("\nAsking first");

  const asked = await deleteTrade(prisma, { schoolId, tradeId: swd.id });
  const impact = !asked.ok && asked.reason === "confirm" ? asked.impact : null;
  ok(
    "the first call deletes nothing and counts what would go",
    impact !== null &&
      impact.levels === 1 &&
      impact.modules === 2 &&
      impact.assignments === 3 &&
      impact.lessons === 1 &&
      impact.marks === 1 &&
      impact.reassessments === 1,
    JSON.stringify(impact),
  );
  ok("and the trade is still there", (await prisma.trade.count({ where: { id: swd.id } })) === 1);

  const key = impact ? tradeImpactKey(impact) : "";
  const wrongName = await deleteTrade(prisma, { schoolId, tradeId: swd.id, confirmName: "Software", confirmedImpact: key });
  ok("a wrong name is asked again", !wrongName.ok && wrongName.reason === "confirm");

  const stale = await deleteTrade(prisma, {
    schoolId,
    tradeId: swd.id,
    confirmName: "Software Development",
    confirmedImpact: "1,2,2,1,0,1",
  });
  ok("counts other than the real ones are asked again", !stale.ok && stale.reason === "confirm");

  // A mark entered after the person looked: the counts they saw are now stale.
  const lateTest = await prisma.assessment.create({
    data: { schoolId, sheetId: webSheet.sheet.id, kind: "CAT", title: "CAT 2", maxScore: 20, createdById: user.id },
  });
  await prisma.mark.create({
    data: { schoolId, assessmentId: lateTest.id, studentId: student.id, score: 10, recordedById: user.id, updatedById: user.id },
  });
  const moved = await deleteTrade(prisma, { schoolId, tradeId: swd.id, confirmName: "Software Development", confirmedImpact: key });
  const movedImpact = !moved.ok && moved.reason === "confirm" ? moved.impact : null;
  ok(
    "a mark entered since is asked again, with the new count",
    movedImpact?.marks === 2 && (await prisma.trade.count({ where: { id: swd.id } })) === 1,
  );

  ok(
    "another school's trade is not found from this school",
    (await deleteTrade(prisma, { schoolId, tradeId: othersSwd.id })).ok === false &&
      ((await deleteTrade(prisma, { schoolId, tradeId: othersSwd.id })) as { reason: string }).reason === "not-found",
  );

  // -------------------------------------------------------------------------
  console.log("\nDeleting");

  const done = await deleteTrade(prisma, {
    schoolId,
    tradeId: swd.id,
    confirmName: "  software development ",
    confirmedImpact: movedImpact ? tradeImpactKey(movedImpact) : "",
  });
  ok("the name, case and outer spaces aside, and the same counts delete it", done.ok, JSON.stringify(done));
  ok("the trade is gone", (await prisma.trade.count({ where: { id: swd.id } })) === 0);
  ok(
    "with its own modules, at every level",
    (await prisma.subject.count({ where: { id: { in: [web.id, l5maths.id] } } })) === 0,
  );
  ok(
    "their mark sheets, tests and marks",
    (await prisma.markSheet.count({ where: { id: webSheet.sheet.id } })) === 0 &&
      (await prisma.assessment.count({ where: { sheetId: webSheet.sheet.id } })) === 0,
  );
  ok("their re-assessments", (await prisma.moduleReassessment.count({ where: { schoolId } })) === 0);
  ok(
    "their teaching posts and teachers",
    (await prisma.staffAssignment.count({ where: { schoolId } })) === 0 &&
      (await prisma.subjectTeacher.count({ where: { schoolId, id: { not: everyTradeTeacher.id } } })) === 0,
  );
  ok(
    "the shared module keeps its teacher for every trade",
    (await prisma.subjectTeacher.count({ where: { id: everyTradeTeacher.id, isActive: true, tradeId: null } })) === 1,
  );
  ok(
    "and their lessons",
    (await prisma.timetableEntry.count({ where: { schoolId } })) === 1 &&
      (await prisma.timetableEntry.count({ where: { id: englishLesson.id } })) === 1,
  );

  const keptLevel = await prisma.physicalClass.findUnique({ where: { id: level.id } });
  ok(
    "the level is kept, without a trade",
    keptLevel !== null && keptLevel.tradeId === null && keptLevel.tradeSchoolId === null,
  );
  ok("the learner and the trainer are kept", (await prisma.student.count({ where: { id: student.id } })) === 1 &&
    (await prisma.staffMember.count({ where: { id: teacher.id } })) === 1);
  ok(
    "the shared module keeps its sheet and mark",
    (await prisma.subject.count({ where: { id: english.id } })) === 1 &&
      (await prisma.mark.count({ where: { assessmentId: englishSheet.test.id } })) === 1,
  );
  ok(
    "the school's other trade keeps its module",
    (await prisma.trade.count({ where: { id: elt.id } })) === 1 &&
      (await prisma.subject.findUnique({ where: { id: wiring.id } }))?.tradeId === elt.id,
  );
  ok(
    "another school's trade of the same name is untouched",
    (await prisma.trade.count({ where: { id: othersSwd.id } })) === 1 &&
      (await prisma.subject.count({ where: { id: othersWeb.id } })) === 1,
  );
  ok("the user who recorded the marks is kept", (await prisma.user.count({ where: { id: user.id } })) === 1);

  // -------------------------------------------------------------------------
  console.log("\nA trade with nothing on it");

  const bare = await deleteTrade(prisma, { schoolId, tradeId: elt.id });
  ok(
    "is still asked first, its module counted",
    !bare.ok && bare.reason === "confirm" && bare.impact.modules === 1 && bare.impact.levels === 0,
  );
  const unused = await tradeIn(schoolId, "Masonry", null);
  const unusedAsk = await deleteTrade(prisma, { schoolId, tradeId: unused.id });
  const unusedImpact = !unusedAsk.ok && unusedAsk.reason === "confirm" ? unusedAsk.impact : null;
  ok("an unused trade is asked first too, with every count zero", unusedImpact !== null &&
    Object.values(unusedImpact).every((count) => count === 0));
  const unusedDone = await deleteTrade(prisma, {
    schoolId,
    tradeId: unused.id,
    confirmName: "Masonry",
    confirmedImpact: unusedImpact ? tradeImpactKey(unusedImpact) : "",
  });
  ok("and deleted once confirmed", unusedDone.ok && (await prisma.trade.count({ where: { id: unused.id } })) === 0);
} finally {
  console.log("\nCleaning up");
  await cleanup();
  ok(
    "verification data removed",
    (await prisma.school.count({ where: { slug: { startsWith: SLUG } } })) === 0 &&
      (await prisma.user.count({ where: { email: USER_EMAIL } })) === 0,
  );
  console.log(`\n${pass} passed, ${fail} failed`);
  await prisma.$disconnect();
}

process.exit(fail === 0 ? 0 : 1);
