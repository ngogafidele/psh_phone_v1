/**
 * Data-layer checks for marks (Studies, 2026-10-26): mark sheets, their tests
 * and the marks on them.
 *
 * Runs against the real database, on two schools of its own: a sheet, test
 * or mark can never point at another school's class, subject, term, sheet or
 * student; one sheet per class, subject and term; one exam per sheet but any
 * number of CATs, with the index names the actions read; the ranges and the
 * non-negative score; the save statement `saveMarksAction` runs (one upsert:
 * a new mark records who entered it, a changed one who changed it, an
 * unchanged one is left alone); and what deleting a test, a class or a
 * subject does to marks.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-marks.mts
 */

import { randomUUID } from "node:crypto";

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { Prisma, PrismaClient } from "../lib/generated/prisma/client.ts";
import { SchoolType } from "../lib/generated/prisma/enums.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-marks";
const TEACHER_EMAIL = "zz-verify-marks-teacher@verify.test";
const DOS_EMAIL = "zz-verify-marks-dos@verify.test";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

/** The error's code, plus the violated index when the pg adapter names one. */
async function rejected(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const meta = error.meta as
        | { driverAdapterError?: { cause?: { constraint?: { index?: string } } } }
        | undefined;
      const index = meta?.driverAdapterError?.cause?.constraint?.index;
      return index ? `${error.code} ${index}` : error.code;
    }
    return error instanceof Error ? error.message.split("\n").at(-1)!.slice(0, 80) : "error";
  }
}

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
  // Sheets first: they are RESTRICT from Subject and from the users, and a
  // cascade from School may reach a subject before its sheets.
  const schools = { schoolId: { in: (await prisma.school.findMany({ where: { slug: { startsWith: SLUG } }, select: { id: true } })).map((s) => s.id) } };
  await withRetry(() => prisma.markSheet.deleteMany({ where: schools }));
  await withRetry(() => prisma.school.deleteMany({ where: { slug: { startsWith: SLUG } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: { in: [TEACHER_EMAIL, DOS_EMAIL] } } }));
}

async function schoolWithClass(suffix: string) {
  const school = await prisma.school.create({
    data: {
      name: `[verify-marks] ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      type: SchoolType.PRIMARY,
      residency: "DAY",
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
  const physicalClass = await prisma.physicalClass.create({
    data: { schoolId: school.id, academicYearId: year.id, name: "Primary 5 A", level: "Primary 5", capacity: 40 },
  });
  const subject = await prisma.subject.create({
    data: { schoolId: school.id, level: "Primary 5", name: "Mathematics", code: "MATH", maxMarks: 100 },
  });
  const students = await Promise.all(
    [1, 2].map((n) =>
      prisma.student.create({
        data: {
          schoolId: school.id,
          studentNumber: `ZZM${suffix.toUpperCase()}2026000${n}`,
          name: `ZZ Verify Student ${suffix}${n}`,
          admissionDate: new Date("2026-09-01"),
        },
      }),
    ),
  );

  return { school, year, term, physicalClass, subject, students };
}

try {
  await cleanup();

  const teacher = await prisma.user.create({
    data: { email: TEACHER_EMAIL, name: "ZZ Verify Teacher", passwordHash: "unusable" },
  });
  const dos = await prisma.user.create({
    data: { email: DOS_EMAIL, name: "ZZ Verify DOS", passwordHash: "unusable" },
  });

  const a = await schoolWithClass("a");
  const b = await schoolWithClass("b");

  const sheetData = (overrides: Partial<Prisma.MarkSheetUncheckedCreateInput> = {}) => ({
    schoolId: a.school.id,
    classId: a.physicalClass.id,
    subjectId: a.subject.id,
    termId: a.term.id,
    maxMarks: 100,
    catPercent: 50,
    createdById: teacher.id,
    ...overrides,
  });

  // -------------------------------------------------------------------------
  console.log("Mark sheets");

  const sheet = await prisma.markSheet.create({ data: sheetData() });
  ok("a sheet is opened for a class, subject and term", sheet.maxMarks === 100 && sheet.catPercent === 50);
  ok(
    "one sheet per class, subject and term",
    (await rejected(() => prisma.markSheet.create({ data: sheetData() }))) ===
      "P2002 MarkSheet_classId_subjectId_termId_key",
  );
  ok(
    "another school's class is refused",
    (await rejected(() => prisma.markSheet.create({ data: sheetData({ classId: b.physicalClass.id }) }))) !== null,
  );
  ok(
    "another school's subject is refused",
    (await rejected(() => prisma.markSheet.create({ data: sheetData({ subjectId: b.subject.id }) }))) !== null,
  );
  ok(
    "another school's term is refused",
    (await rejected(() => prisma.markSheet.create({ data: sheetData({ termId: b.term.id }) }))) !== null,
  );
  ok(
    "a maximum of 0 is refused",
    (await rejected(() =>
      prisma.markSheet.create({ data: sheetData({ subjectId: b.subject.id, schoolId: b.school.id, classId: b.physicalClass.id, termId: b.term.id, maxMarks: 0 }) }),
    )) !== null,
  );
  ok(
    "a CAT share over 100% is refused",
    (await rejected(() =>
      prisma.markSheet.create({ data: sheetData({ subjectId: b.subject.id, schoolId: b.school.id, classId: b.physicalClass.id, termId: b.term.id, catPercent: 101 }) }),
    )) !== null,
  );

  // -------------------------------------------------------------------------
  console.log("\nTests");

  const test = (data: { kind: "CAT" | "EXAM"; title: string; maxScore?: number; sheetId?: string; schoolId?: string }) => () =>
    prisma.assessment.create({
      data: {
        schoolId: data.schoolId ?? a.school.id,
        sheetId: data.sheetId ?? sheet.id,
        kind: data.kind,
        title: data.title,
        maxScore: data.maxScore ?? 20,
        createdById: teacher.id,
      },
    });

  const cat1 = await test({ kind: "CAT", title: "CAT 1" })();
  const cat2 = await test({ kind: "CAT", title: "CAT 2", maxScore: 30 })();
  const cat3 = await test({ kind: "CAT", title: "CAT 3", maxScore: 10 })();
  ok("a sheet may have many CATs", (await prisma.assessment.count({ where: { sheetId: sheet.id, kind: "CAT" } })) === 3);

  const exam = await test({ kind: "EXAM", title: "Exam", maxScore: 80 })();
  ok(
    "but one exam, reported by index name",
    (await rejected(test({ kind: "EXAM", title: "Exam 2" }))) === "P2002 Assessment_one_exam",
  );
  ok(
    "a name is unique on the sheet, reported by index name",
    (await rejected(test({ kind: "CAT", title: "CAT 1" }))) === "P2002 Assessment_sheetId_title_key",
  );
  ok("a blank name is refused", (await rejected(test({ kind: "CAT", title: "   " }))) !== null);
  ok("a test out of 0 is refused", (await rejected(test({ kind: "CAT", title: "Zero", maxScore: 0 }))) !== null);
  ok("a test out of 1001 is refused", (await rejected(test({ kind: "CAT", title: "Big", maxScore: 1001 }))) !== null);
  ok(
    "a test cannot be put on another school's sheet",
    (await rejected(test({ kind: "CAT", title: "Elsewhere", schoolId: b.school.id }))) !== null,
  );

  // -------------------------------------------------------------------------
  console.log("\nMarks");

  const mark = (data: { assessmentId?: string; studentId?: string; score?: number; schoolId?: string }) => () =>
    prisma.mark.create({
      data: {
        schoolId: data.schoolId ?? a.school.id,
        assessmentId: data.assessmentId ?? cat1.id,
        studentId: data.studentId ?? a.students[0].id,
        score: data.score ?? 15,
        recordedById: teacher.id,
        updatedById: teacher.id,
      },
    });

  ok("a negative score is refused", (await rejected(mark({ score: -1 }))) !== null);
  ok(
    "another school's student is refused",
    (await rejected(mark({ studentId: b.students[0].id }))) !== null,
  );

  // The statement saveMarksAction runs, for two new marks.
  const upsert = (cells: { assessmentId: string; studentId: string; score: number }[], userId: string) =>
    prisma.$executeRaw`
      INSERT INTO "Mark" ("id", "schoolId", "assessmentId", "studentId", "score", "recordedById", "updatedById", "createdAt", "updatedAt")
      VALUES ${Prisma.join(
        cells.map(
          (cell) =>
            Prisma.sql`(${randomUUID()}, ${a.school.id}, ${cell.assessmentId}, ${cell.studentId}, ${cell.score}, ${userId}, ${userId}, now(), now())`,
        ),
      )}
      ON CONFLICT ("assessmentId", "studentId") DO UPDATE
        SET "score" = EXCLUDED."score", "updatedById" = EXCLUDED."updatedById", "updatedAt" = now()
        WHERE "Mark"."score" IS DISTINCT FROM EXCLUDED."score"`;

  const [s1, s2] = a.students;
  await upsert(
    [
      { assessmentId: cat1.id, studentId: s1.id, score: 15 },
      { assessmentId: cat1.id, studentId: s2.id, score: 18 },
    ],
    teacher.id,
  );
  const first = await prisma.mark.findUniqueOrThrow({
    where: { assessmentId_studentId: { assessmentId: cat1.id, studentId: s1.id } },
  });
  ok(
    "a new mark records who entered it",
    first.score === 15 && first.recordedById === teacher.id && first.updatedById === teacher.id,
  );
  ok(
    "one mark per student per test",
    (await rejected(mark({ assessmentId: cat1.id, studentId: s1.id }))) === "P2002 Mark_assessmentId_studentId_key",
  );

  await upsert(
    [
      { assessmentId: cat1.id, studentId: s1.id, score: 17 },
      { assessmentId: cat1.id, studentId: s2.id, score: 18 },
    ],
    dos.id,
  );
  const changed = await prisma.mark.findUniqueOrThrow({
    where: { assessmentId_studentId: { assessmentId: cat1.id, studentId: s1.id } },
  });
  const unchanged = await prisma.mark.findUniqueOrThrow({
    where: { assessmentId_studentId: { assessmentId: cat1.id, studentId: s2.id } },
  });
  ok(
    "a changed mark records who changed it, and keeps who entered it",
    changed.score === 17 && changed.updatedById === dos.id && changed.recordedById === teacher.id,
  );
  ok("an unchanged mark is left alone", unchanged.updatedById === teacher.id);

  // -------------------------------------------------------------------------
  console.log("\nDeleting");

  await upsert(
    [
      { assessmentId: cat3.id, studentId: s1.id, score: 7 },
      { assessmentId: cat3.id, studentId: s2.id, score: 9 },
      { assessmentId: cat2.id, studentId: s1.id, score: 25 },
      { assessmentId: exam.id, studentId: s1.id, score: 60 },
    ],
    teacher.id,
  );
  await prisma.assessment.delete({ where: { id: cat3.id } });
  ok("deleting a test deletes its marks", (await prisma.mark.count({ where: { assessmentId: cat3.id } })) === 0);
  ok(
    "and leaves the other tests' marks",
    (await prisma.mark.count({ where: { assessment: { sheetId: sheet.id } } })) === 4,
  );

  ok(
    "a subject with a sheet cannot be deleted (RESTRICT)",
    (await rejected(() => prisma.subject.delete({ where: { id: a.subject.id } }))) !== null,
  );

  await prisma.physicalClass.delete({ where: { id: a.physicalClass.id } });
  ok(
    "deleting the class deletes its sheets, tests and marks",
    (await prisma.markSheet.count({ where: { id: sheet.id } })) === 0 &&
      (await prisma.assessment.count({ where: { sheetId: sheet.id } })) === 0 &&
      (await prisma.mark.count({ where: { schoolId: a.school.id } })) === 0,
  );
  ok("the students are kept", (await prisma.student.count({ where: { schoolId: a.school.id } })) === 2);

  console.log("\nCleaning up");
  await cleanup();
  ok("verification data removed", (await prisma.school.count({ where: { slug: { startsWith: SLUG } } })) === 0);
} catch (error) {
  console.error(error);
  fail += 1;
  await cleanup().catch(() => undefined);
}

console.log(`\n${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
