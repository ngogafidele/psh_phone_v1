/**
 * Data-layer checks for TVET marks, results and competence (TVET Studies
 * stage 2, 2026-12-09; migrations 20261209150000_tvet_assessment_kinds and
 * 20261209151000_tvet_marks).
 *
 * On schools of their own: a sheet's scheme decides its tests' kinds (CATs and
 * an exam, or formative, integrated and comprehensive), and cannot change once
 * it has a test; a re-assessment is a whole % from 0 to 100, one per learner,
 * module and level, inside one school, with who recorded and last changed it;
 * pass lines are 1-100, one row per academic year, RTB's 50/50/70 until a
 * school sets its own, a new year reading the year before until it has its
 * own, and changing one year leaving every other alone; a year note holds a
 * decision or a deliberation, never both. Sheets opened before the migration
 * are all CATs and an exam.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-tvet-marks.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { ResidencyType, SchoolCategory } from "../lib/generated/prisma/enums.ts";
import { DEFAULT_PASS_LINES } from "../lib/marks.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-tvet-marks";
const USER_EMAIL = "zz-verify-tvet-marks@verify.test";
const OTHER_EMAIL = "zz-verify-tvet-marks-other@verify.test";
/** When the scheme column arrived; every sheet before it is CATs and an exam. */
const MIGRATED = new Date("2026-12-09T15:10:00Z");

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

/** True when the database refuses the work. */
async function refused(work: () => Promise<unknown>) {
  try {
    await work();
    return false;
  } catch {
    return true;
  }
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
  const schools = { schoolId: { in: ids } };
  // RESTRICT from Subject and from the users: these go before the schools.
  await withRetry(() => prisma.markSheet.deleteMany({ where: schools }));
  await withRetry(() => prisma.moduleReassessment.deleteMany({ where: schools }));
  await withRetry(() => prisma.tvetPassLine.deleteMany({ where: schools }));
  await withRetry(() => prisma.yearReportNote.deleteMany({ where: schools }));
  await withRetry(() => prisma.school.deleteMany({ where: { slug: { startsWith: SLUG } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: { in: [USER_EMAIL, OTHER_EMAIL] } } }));
}

async function tvetSchool(suffix: string) {
  const school = await prisma.school.create({
    data: {
      name: `[verify-tvet-marks] ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      category: SchoolCategory.TVET,
      type: null,
      hasNursery: false,
      residency: ResidencyType.DAY,
      location: "Test",
      studentNumberPrefix: `ZZV${suffix.toUpperCase()}`,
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
  const nextYear = await prisma.academicYear.create({
    data: {
      schoolId: school.id,
      name: "2027-2028",
      startDate: new Date("2027-09-01"),
      endDate: new Date("2028-08-31"),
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
  const physicalClass = await prisma.physicalClass.create({
    data: { schoolId: school.id, academicYearId: year.id, name: "Level 4 A", level: "Level 4", capacity: 40 },
  });
  const modules = await Promise.all(
    ["Communication", "Mathematics"].map((name) =>
      prisma.subject.create({ data: { schoolId: school.id, level: "Level 4", name, maxMarks: 100 } }),
    ),
  );
  const student = await prisma.student.create({
    data: {
      schoolId: school.id,
      studentNumber: `ZZV${suffix.toUpperCase()}20260001`,
      name: `ZZ Verify Learner ${suffix}`,
      admissionDate: new Date("2026-09-01"),
    },
  });

  return { school, year, nextYear, term, physicalClass, modules, student };
}

await cleanup();

try {
  const user = await prisma.user.create({
    data: { email: USER_EMAIL, name: "ZZ Verify DOS", passwordHash: "unusable" },
  });
  const otherUser = await prisma.user.create({
    data: { email: OTHER_EMAIL, name: "ZZ Verify Admin", passwordHash: "unusable" },
  });

  const a = await tvetSchool("a");
  const b = await tvetSchool("b");

  // -------------------------------------------------------------------------
  console.log("\nMarking schemes");

  const sheetOf = (subjectId: string, scheme?: "CAT_EXAM" | "TVET") =>
    prisma.markSheet.create({
      data: {
        schoolId: a.school.id,
        classId: a.physicalClass.id,
        subjectId,
        termId: a.term.id,
        maxMarks: 100,
        catPercent: 50,
        createdById: user.id,
        ...(scheme ? { scheme } : {}),
      },
    });
  const testOf = (data: { sheetId: string; scheme?: "CAT_EXAM" | "TVET"; kind: string; title: string; schoolId?: string }) =>
    prisma.assessment.create({
      data: {
        schoolId: data.schoolId ?? a.school.id,
        sheetId: data.sheetId,
        ...(data.scheme ? { scheme: data.scheme } : {}),
        kind: data.kind as "CAT",
        title: data.title,
        maxScore: 20,
        createdById: user.id,
      },
    });

  const catSheet = await sheetOf(a.modules[0].id);
  ok("a sheet is CATs and an exam unless opened otherwise", catSheet.scheme === "CAT_EXAM");
  const tvetSheet = await sheetOf(a.modules[1].id, "TVET");
  ok("a TVET sheet is opened as such", tvetSheet.scheme === "TVET");

  const formative = await testOf({ sheetId: tvetSheet.id, scheme: "TVET", kind: "FORMATIVE", title: "Formative 1" });
  ok("a TVET sheet takes a formative test", formative.kind === "FORMATIVE");
  ok(
    "and an integrated and a comprehensive one",
    !(await refused(() => testOf({ sheetId: tvetSheet.id, scheme: "TVET", kind: "INTEGRATED", title: "Integrated 1" }))) &&
      !(await refused(() => testOf({ sheetId: tvetSheet.id, scheme: "TVET", kind: "COMPREHENSIVE", title: "Comprehensive" }))),
  );
  ok(
    "a TVET sheet refuses a CAT",
    await refused(() => testOf({ sheetId: tvetSheet.id, scheme: "TVET", kind: "CAT", title: "CAT 1" })),
  );
  ok(
    "a test cannot claim the other scheme to get one in",
    await refused(() => testOf({ sheetId: tvetSheet.id, scheme: "CAT_EXAM", kind: "CAT", title: "CAT 1" })),
  );
  ok(
    "a CAT sheet takes a CAT and an exam",
    !(await refused(() => testOf({ sheetId: catSheet.id, kind: "CAT", title: "CAT 1" }))) &&
      !(await refused(() => testOf({ sheetId: catSheet.id, kind: "EXAM", title: "Exam" }))),
  );
  ok(
    "a CAT sheet refuses a formative test, whichever scheme the test claims",
    (await refused(() => testOf({ sheetId: catSheet.id, kind: "FORMATIVE", title: "Formative 1" }))) &&
      (await refused(() => testOf({ sheetId: catSheet.id, scheme: "TVET", kind: "FORMATIVE", title: "Formative 2" }))),
  );
  ok(
    "a sheet's scheme cannot change once it has tests",
    (await refused(() => prisma.markSheet.update({ where: { id: tvetSheet.id }, data: { scheme: "CAT_EXAM" } }))) &&
      (await refused(() => prisma.markSheet.update({ where: { id: catSheet.id }, data: { scheme: "TVET" } }))),
  );
  ok(
    "the tests keep their kinds and scheme",
    (await prisma.assessment.count({ where: { sheetId: tvetSheet.id, scheme: "TVET" } })) === 3 &&
      (await prisma.assessment.count({ where: { sheetId: catSheet.id, scheme: "CAT_EXAM" } })) === 2,
  );
  ok(
    "a test cannot be put on another school's sheet",
    await refused(() =>
      testOf({ sheetId: tvetSheet.id, scheme: "TVET", kind: "FORMATIVE", title: "Formative 9", schoolId: b.school.id }),
    ),
  );
  ok(
    "every sheet opened before the migration is CATs and an exam",
    (await prisma.markSheet.count({
      where: { createdAt: { lt: MIGRATED }, scheme: { not: "CAT_EXAM" } },
    })) === 0,
  );

  // -------------------------------------------------------------------------
  console.log("\nRe-assessments");

  const reassess = (data: {
    percent: number;
    schoolId?: string;
    classId?: string;
    subjectId?: string;
    studentId?: string;
  }) =>
    prisma.moduleReassessment.create({
      data: {
        schoolId: data.schoolId ?? a.school.id,
        classId: data.classId ?? a.physicalClass.id,
        subjectId: data.subjectId ?? a.modules[1].id,
        studentId: data.studentId ?? a.student.id,
        percent: data.percent,
        recordedById: user.id,
        updatedById: user.id,
      },
    });

  const first = await reassess({ percent: 72 });
  ok("a re-assessment is recorded with who recorded it", first.percent === 72 && first.recordedById === user.id);
  ok("0 and 100 are allowed", !(await refused(() => reassess({ percent: 0, subjectId: a.modules[0].id }))));
  ok(
    "under 0 or over 100 is refused",
    (await refused(() => prisma.moduleReassessment.update({ where: { id: first.id }, data: { percent: -1 } }))) &&
      (await refused(() => prisma.moduleReassessment.update({ where: { id: first.id }, data: { percent: 101 } }))),
  );
  const changed = await prisma.moduleReassessment.update({
    where: { id: first.id },
    data: { percent: 100, updatedById: otherUser.id },
  });
  ok(
    "a change keeps who recorded it and records who changed it",
    changed.recordedById === user.id && changed.updatedById === otherUser.id && changed.percent === 100,
  );
  ok("one per learner, module and level", await refused(() => reassess({ percent: 60 })));
  ok("another school's learner is refused", await refused(() => reassess({ percent: 60, studentId: b.student.id })));
  ok("another school's level is refused", await refused(() => reassess({ percent: 60, classId: b.physicalClass.id })));
  ok("another school's module is refused", await refused(() => reassess({ percent: 60, subjectId: b.modules[1].id })));
  ok(
    "a module with re-assessments cannot be deleted",
    await refused(() => prisma.subject.delete({ where: { id: a.modules[1].id } })),
  );

  // -------------------------------------------------------------------------
  console.log("\nPass lines");

  ok(
    "RTB's lines are the defaults: 50% complementary and general, 70% specific",
    DEFAULT_PASS_LINES.complementary === 50 && DEFAULT_PASS_LINES.general === 50 && DEFAULT_PASS_LINES.specific === 70,
  );

  /** The lines a year reads, as `getPassLines` finds them. */
  const linesFor = async (school: { id: string }, year: { startDate: Date }) =>
    prisma.tvetPassLine.findFirst({
      where: { schoolId: school.id, academicYear: { startDate: { lte: year.startDate } } },
      orderBy: { academicYear: { startDate: "desc" } },
    });

  ok("a school with none set reads the defaults", (await linesFor(a.school, a.year)) === null);

  const lineOf = (data: {
    academicYearId: string;
    schoolId?: string;
    complementary?: number;
    general?: number;
    specific?: number;
    updatedById?: string;
  }) =>
    prisma.tvetPassLine.create({
      data: {
        schoolId: data.schoolId ?? a.school.id,
        academicYearId: data.academicYearId,
        complementaryPercent: data.complementary ?? 50,
        generalPercent: data.general ?? 55,
        specificPercent: data.specific ?? 75,
        updatedById: data.updatedById ?? user.id,
      },
    });

  ok(
    "0 is refused",
    (await refused(() => lineOf({ academicYearId: a.year.id, complementary: 0 }))) &&
      (await refused(() => lineOf({ academicYearId: a.year.id, general: 0 }))) &&
      (await refused(() => lineOf({ academicYearId: a.year.id, specific: 0 }))),
  );
  ok("over 100 is refused", await refused(() => lineOf({ academicYearId: a.year.id, specific: 101 })));
  const thisYear = await lineOf({ academicYearId: a.year.id });
  ok("1 to 100 is kept, with who set it", thisYear.generalPercent === 55 && thisYear.updatedById === user.id);
  ok("one row per academic year", await refused(() => lineOf({ academicYearId: a.year.id })));
  ok(
    "another school's year is refused",
    await refused(() => lineOf({ academicYearId: b.year.id, schoolId: a.school.id })),
  );

  const carried = await linesFor(a.school, a.nextYear);
  ok("a new year reads last year's until it has its own", carried?.id === thisYear.id);

  const nextYearLine = await lineOf({ academicYearId: a.nextYear.id, general: 60, updatedById: otherUser.id });
  ok("once set, the new year reads its own", (await linesFor(a.school, a.nextYear))?.id === nextYearLine.id);
  await prisma.tvetPassLine.update({ where: { id: nextYearLine.id }, data: { specificPercent: 80 } });
  const before = await prisma.tvetPassLine.findUniqueOrThrow({ where: { id: thisYear.id } });
  ok(
    "changing one year leaves the other alone",
    before.complementaryPercent === 50 && before.generalPercent === 55 && before.specificPercent === 75,
  );
  ok("nor touches another school's", (await linesFor(b.school, b.year)) === null);

  // -------------------------------------------------------------------------
  console.log("\nYear decisions");

  const note = (data: { decision?: "PROMOTED"; deliberation?: "PROMOTED_FIRST_SITTING" }) =>
    prisma.yearReportNote.upsert({
      where: { classId_studentId: { classId: a.physicalClass.id, studentId: a.student.id } },
      create: {
        schoolId: a.school.id,
        classId: a.physicalClass.id,
        studentId: a.student.id,
        decision: data.decision ?? null,
        deliberation: data.deliberation ?? null,
        updatedById: user.id,
      },
      update: { decision: data.decision ?? null, deliberation: data.deliberation ?? null },
    });

  ok("a note may hold a deliberation", (await note({ deliberation: "PROMOTED_FIRST_SITTING" })).deliberation === "PROMOTED_FIRST_SITTING");
  ok("or a decision", (await note({ decision: "PROMOTED" })).decision === "PROMOTED");
  ok(
    "never both",
    await refused(() => note({ decision: "PROMOTED", deliberation: "PROMOTED_FIRST_SITTING" })),
  );
} finally {
  console.log("\nCleaning up");
  await cleanup();
  ok("verification data removed", (await prisma.school.count({ where: { slug: { startsWith: SLUG } } })) === 0);
}

console.log(`\n${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
