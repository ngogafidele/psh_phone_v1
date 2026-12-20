/**
 * Data-layer checks for deleting a TVET module (2026-12-16, lib/module-delete.ts;
 * no migration). Runs the exact code the action runs.
 *
 * A module with any mark, or any re-assessment, is refused and nothing goes.
 * Otherwise deleting asks first, always, with the counts; it acts only on the
 * module's name (case and outer spaces aside) and those same counts, and asks
 * again if they moved; a mark that arrives in between refuses it. It deletes
 * the module with its empty mark sheets and their tests, its teachers (on the
 * level and per trade), its teaching posts and its lessons; it keeps the
 * level, its learners, the trade and the school's other modules with theirs.
 * Another school's module is not found.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-module-delete.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { ModuleKind, ResidencyType, SchoolCategory } from "../lib/generated/prisma/enums.ts";
import { deleteModule, moduleImpactKey } from "../lib/module-delete.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-module-delete";
const USER_EMAIL = "zz-verify-module-delete@sms.demo";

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
      name: `[verify-module-delete] ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      category: SchoolCategory.TVET,
      type: null,
      hasNursery: false,
      residency: ResidencyType.DAY,
      location: "Test",
      studentNumberPrefix: `ZZM${suffix.toUpperCase()}`,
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

  const swd = await prisma.trade.create({ data: { schoolId, name: "Software Development", sector: "Test", code: "SWD" } });

  const moduleOf = (inSchool: string, name: string, tradeId: string | null, kind: ModuleKind) =>
    prisma.subject.create({
      data: {
        schoolId: inSchool,
        level: "Level 4",
        name,
        tradeId,
        tradeSchoolId: tradeId ? inSchool : null,
        kind,
        credits: 5,
        maxMarks: 50,
      },
    });
  const marked = await moduleOf(schoolId, "Develop a website", swd.id, ModuleKind.SPECIFIC);
  const reassessed = await moduleOf(schoolId, "Database design", swd.id, ModuleKind.SPECIFIC);
  const target = await moduleOf(schoolId, "English", null, ModuleKind.COMPLEMENTARY);
  const unused = await moduleOf(schoolId, "Entrepreneurship", null, ModuleKind.GENERAL);
  const othersModule = await moduleOf(b.school.id, "English", null, ModuleKind.COMPLEMENTARY);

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
    data: { schoolId, studentNumber: "ZZMA20260001", name: "ZZ Verify Learner", admissionDate: new Date("2026-09-01") },
  });
  const teacher = await prisma.staffMember.create({
    data: {
      schoolId,
      staffNumber: "ZZM-STF-0001",
      name: "ZZ Verify Trainer",
      gender: "FEMALE",
      position: "TEACHER",
      employmentType: "FULL_TIME",
      hireDate: new Date("2020-01-01T00:00:00Z"),
    },
  });

  /** A TVET sheet with one formative test, and no mark yet. */
  async function sheetWithTest(subjectId: string) {
    const sheet = await prisma.markSheet.create({
      data: {
        schoolId,
        classId: level.id,
        subjectId,
        termId: a.term.id,
        maxMarks: 50,
        catPercent: 50,
        scheme: "TVET",
        createdById: user.id,
      },
    });
    const test = await prisma.assessment.create({
      data: { schoolId, sheetId: sheet.id, scheme: "TVET", kind: "FORMATIVE", title: "Formative 1", maxScore: 20, createdById: user.id },
    });
    return { sheet, test };
  }
  const markOn = (assessmentId: string) =>
    prisma.mark.create({
      data: { schoolId, assessmentId, studentId: student.id, score: 15, recordedById: user.id, updatedById: user.id },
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

  // -------------------------------------------------------------------------
  console.log("\nA module with marks is refused");

  const markedSheet = await sheetWithTest(marked.id);
  await markOn(markedSheet.test.id);
  const refused = await deleteModule(prisma, {
    schoolId,
    subjectId: marked.id,
    confirmName: marked.name,
    confirmedImpact: "1,1,0,0",
  });
  ok(
    "a mark refuses it, even with the name and counts",
    !refused.ok && refused.reason === "has-marks" && refused.marks === 1,
    JSON.stringify(refused),
  );
  ok(
    "and nothing went",
    (await prisma.subject.count({ where: { id: marked.id } })) === 1 &&
      (await prisma.mark.count({ where: { assessmentId: markedSheet.test.id } })) === 1,
  );

  await prisma.moduleReassessment.create({
    data: { schoolId, classId: level.id, subjectId: reassessed.id, studentId: student.id, percent: 72, recordedById: user.id, updatedById: user.id },
  });
  const refusedRe = await deleteModule(prisma, { schoolId, subjectId: reassessed.id });
  ok(
    "a re-assessment refuses it too",
    !refusedRe.ok && refusedRe.reason === "has-marks" && refusedRe.reassessments === 1 && refusedRe.marks === 0,
  );

  // -------------------------------------------------------------------------
  console.log("\nAsking first");

  const targetSheet = await sheetWithTest(target.id);
  await prisma.subjectTeacher.create({
    data: { schoolId, subjectId: target.id, staffMemberId: teacher.id, academicYearId: a.year.id, assignedById: user.id },
  });
  await prisma.subjectTeacher.create({
    data: {
      schoolId,
      subjectId: target.id,
      staffMemberId: teacher.id,
      academicYearId: a.year.id,
      tradeId: swd.id,
      tradeSchoolId: schoolId,
      assignedById: user.id,
    },
  });
  await prisma.staffAssignment.create({
    data: { schoolId, staffMemberId: teacher.id, classId: level.id, academicYearId: a.year.id, subjectId: target.id, subjectSchoolId: schoolId },
  });
  await lessonOf(target.id, 1);
  const markedLesson = await lessonOf(marked.id, 2);

  const asked = await deleteModule(prisma, { schoolId, subjectId: target.id });
  const impact = !asked.ok && asked.reason === "confirm" ? asked.impact : null;
  ok(
    "the first call deletes nothing and counts what would go",
    impact !== null && impact.sheets === 1 && impact.tests === 1 && impact.assignments === 3 && impact.lessons === 1,
    JSON.stringify(impact),
  );
  ok("and the module is still there", (await prisma.subject.count({ where: { id: target.id } })) === 1);

  const key = impact ? moduleImpactKey(impact) : "";
  const wrongName = await deleteModule(prisma, { schoolId, subjectId: target.id, confirmName: "Engl", confirmedImpact: key });
  ok("a wrong name is asked again", !wrongName.ok && wrongName.reason === "confirm");

  const stale = await deleteModule(prisma, { schoolId, subjectId: target.id, confirmName: "English", confirmedImpact: "0,0,0,0" });
  ok("stale counts are asked again", !stale.ok && stale.reason === "confirm");

  const others = await deleteModule(prisma, { schoolId: b.school.id, subjectId: target.id, confirmName: "English", confirmedImpact: key });
  ok("from another school it is not found", !others.ok && others.reason === "not-found");

  // A mark arriving after the counts were shown refuses the delete.
  const late = await markOn(targetSheet.test.id);
  const lateTry = await deleteModule(prisma, { schoolId, subjectId: target.id, confirmName: "English", confirmedImpact: key });
  ok("a mark entered after asking refuses it", !lateTry.ok && lateTry.reason === "has-marks");
  await prisma.mark.delete({ where: { id: late.id } });

  // -------------------------------------------------------------------------
  console.log("\nDeleting");

  const done = await deleteModule(prisma, { schoolId, subjectId: target.id, confirmName: "  english ", confirmedImpact: key });
  ok("the name (case and spaces aside) and the same counts delete it", done.ok, JSON.stringify(done));
  ok("the module is gone", (await prisma.subject.count({ where: { id: target.id } })) === 0);
  ok(
    "with its sheet, test, teachers, post and lesson",
    (await prisma.markSheet.count({ where: { subjectId: target.id } })) === 0 &&
      (await prisma.assessment.count({ where: { id: targetSheet.test.id } })) === 0 &&
      (await prisma.subjectTeacher.count({ where: { subjectId: target.id } })) === 0 &&
      (await prisma.staffAssignment.count({ where: { subjectId: target.id } })) === 0 &&
      (await prisma.timetableEntry.count({ where: { subjectId: target.id } })) === 0,
  );
  ok(
    "the level, its learner, the trade and the other modules stay, with their marks and lessons",
    (await prisma.physicalClass.count({ where: { id: level.id } })) === 1 &&
      (await prisma.student.count({ where: { id: student.id } })) === 1 &&
      (await prisma.trade.count({ where: { id: swd.id } })) === 1 &&
      (await prisma.subject.count({ where: { id: { in: [marked.id, reassessed.id, unused.id, othersModule.id] } } })) === 4 &&
      (await prisma.mark.count({ where: { assessmentId: markedSheet.test.id } })) === 1 &&
      (await prisma.timetableEntry.count({ where: { id: markedLesson.id } })) === 1 &&
      (await prisma.user.count({ where: { id: user.id } })) === 1,
  );

  const unusedAsk = await deleteModule(prisma, { schoolId, subjectId: unused.id });
  const unusedImpact = !unusedAsk.ok && unusedAsk.reason === "confirm" ? unusedAsk.impact : null;
  ok(
    "an unused module is asked first too, with every count zero",
    unusedImpact !== null && Object.values(unusedImpact).every((count) => count === 0),
  );
  const unusedDone = await deleteModule(prisma, {
    schoolId,
    subjectId: unused.id,
    confirmName: "Entrepreneurship",
    confirmedImpact: unusedImpact ? moduleImpactKey(unusedImpact) : "",
  });
  ok("and deleted once confirmed", unusedDone.ok && (await prisma.subject.count({ where: { id: unused.id } })) === 0);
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
