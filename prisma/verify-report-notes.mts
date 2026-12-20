/**
 * Data-layer checks for report card notes (report cards stage 2, 2026-11-04):
 * a term note (the class teacher's remark, the head teacher's comment) and a
 * year note (the decision, the head teacher's comment).
 *
 * Runs against the real database, on two schools of its own: a note can never
 * point at another school's class, term or student; one note per student and
 * class (and term); texts are never blank and at most 160 characters; the
 * save statements `saveReportNotesAction` runs (insert, or replace on a second
 * save); and a note goes with its student and its class.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-report-notes.mts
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

const SLUG = "zz-verify-notes";
const USER_EMAIL = "zz-verify-notes@verify.test";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

/** The error's code, plus the violated constraint when the pg adapter names one. */
async function rejected(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const meta = error.meta as
        | { driverAdapterError?: { cause?: { constraint?: { index?: string }; originalMessage?: string } } }
        | undefined;
      const cause = meta?.driverAdapterError?.cause;
      const detail = cause?.constraint?.index ?? cause?.originalMessage ?? "";
      return `${error.code} ${detail}`.trim();
    }
    return error instanceof Error ? error.message.split("\n").at(-1)!.slice(0, 120) : "error";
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
  // Notes first: they are RESTRICT from the user who wrote them.
  const ids = (await withRetry(() => prisma.school.findMany({ where: { slug: { startsWith: SLUG } }, select: { id: true } }))).map(
    (s) => s.id,
  );
  await withRetry(() => prisma.termReportNote.deleteMany({ where: { schoolId: { in: ids } } }));
  await withRetry(() => prisma.yearReportNote.deleteMany({ where: { schoolId: { in: ids } } }));
  await withRetry(() => prisma.school.deleteMany({ where: { slug: { startsWith: SLUG } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: USER_EMAIL } }));
}

async function schoolWithClass(suffix: string) {
  const school = await prisma.school.create({
    data: {
      name: `[verify-notes] ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      type: SchoolType.PRIMARY,
      residency: "DAY",
      location: "Test",
      studentNumberPrefix: `ZZN${suffix.toUpperCase()}`,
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
  const students = await Promise.all(
    [1, 2].map((n) =>
      prisma.student.create({
        data: {
          schoolId: school.id,
          studentNumber: `ZZN${suffix.toUpperCase()}2026000${n}`,
          name: `ZZ Verify Notes ${suffix}${n}`,
          admissionDate: new Date("2026-09-01"),
        },
      }),
    ),
  );

  return { school, term, physicalClass, students };
}

try {
  await cleanup();

  const user = await prisma.user.create({
    data: { email: USER_EMAIL, name: "ZZ Verify Notes", passwordHash: "unusable" },
  });
  const a = await schoolWithClass("a");
  const b = await schoolWithClass("b");

  const termNote = (over: Partial<Prisma.TermReportNoteUncheckedCreateInput> = {}) =>
    prisma.termReportNote.create({
      data: {
        schoolId: a.school.id,
        classId: a.physicalClass.id,
        termId: a.term.id,
        studentId: a.students[0].id,
        classTeacherRemark: "A good start.",
        updatedById: user.id,
        ...over,
      },
    });

  console.log("Term notes");
  const first = await termNote({ classTeacherRemark: "x".repeat(160) });
  ok("a remark of 160 characters is kept", first.classTeacherRemark?.length === 160);

  const duplicate = await rejected(() => termNote());
  ok("one note per student, class and term", duplicate?.startsWith("P2002") ?? false, duplicate ?? "accepted");
  await prisma.termReportNote.delete({ where: { id: first.id } });

  const long = await rejected(() => termNote({ classTeacherRemark: "x".repeat(161) }));
  ok("161 characters are refused", long !== null && long.includes("TermReportNote_classTeacherRemark_length"), long ?? "accepted");

  const blank = await rejected(() => termNote({ classTeacherRemark: "   " }));
  ok("a blank remark is refused (stored as nothing instead)", blank !== null, blank ?? "accepted");

  const longComment = await rejected(() => termNote({ classTeacherRemark: null, headTeacherComment: "y".repeat(161) }));
  ok(
    "the head teacher's comment has the same limit",
    longComment !== null && longComment.includes("TermReportNote_headTeacherComment_length"),
    longComment ?? "accepted",
  );

  const otherStudent = await rejected(() => termNote({ studentId: b.students[0].id }));
  ok("never another school's student", otherStudent?.startsWith("P2003") ?? false, otherStudent ?? "accepted");

  const otherClass = await rejected(() => termNote({ classId: b.physicalClass.id }));
  ok("never another school's class", otherClass?.startsWith("P2003") ?? false, otherClass ?? "accepted");

  const otherTerm = await rejected(() => termNote({ termId: b.term.id }));
  ok("never another school's term", otherTerm?.startsWith("P2003") ?? false, otherTerm ?? "accepted");

  console.log("Year notes");
  const yearNote = (over: Partial<Prisma.YearReportNoteUncheckedCreateInput> = {}) =>
    prisma.yearReportNote.create({
      data: {
        schoolId: a.school.id,
        classId: a.physicalClass.id,
        studentId: a.students[0].id,
        decision: "PROMOTED",
        updatedById: user.id,
        ...over,
      },
    });

  const promoted = await yearNote();
  ok("a decision is kept", promoted.decision === "PROMOTED");
  const yearDuplicate = await rejected(() => yearNote());
  ok("one year note per student and class", yearDuplicate?.startsWith("P2002") ?? false, yearDuplicate ?? "accepted");
  const yearLong = await rejected(() => yearNote({ studentId: a.students[1].id, headTeacherComment: "z".repeat(161) }));
  ok("the year comment's limit", yearLong !== null && yearLong.includes("YearReportNote_headTeacherComment_length"), yearLong ?? "accepted");
  const yearOther = await rejected(() => yearNote({ studentId: b.students[0].id }));
  ok("never another school's student, for the year", yearOther?.startsWith("P2003") ?? false, yearOther ?? "accepted");
  await prisma.yearReportNote.delete({ where: { id: promoted.id } });

  console.log("The save statements");
  const saveTerm = (remark: string | null, comment: string | null) =>
    prisma.$executeRaw`
      INSERT INTO "TermReportNote" ("id", "schoolId", "classId", "termId", "studentId", "classTeacherRemark", "headTeacherComment", "updatedById", "createdAt", "updatedAt")
      VALUES (${randomUUID()}, ${a.school.id}, ${a.physicalClass.id}, ${a.term.id}, ${a.students[0].id}, ${remark}, ${comment}, ${user.id}, now(), now())
      ON CONFLICT ("classId", "termId", "studentId") DO UPDATE
        SET "classTeacherRemark" = EXCLUDED."classTeacherRemark", "headTeacherComment" = EXCLUDED."headTeacherComment",
            "updatedById" = EXCLUDED."updatedById", "updatedAt" = now()`;

  await saveTerm("First remark.", null);
  await saveTerm("Second remark.", "Well done.");
  const saved = await prisma.termReportNote.findMany({ where: { classId: a.physicalClass.id, studentId: a.students[0].id } });
  ok(
    "a second save replaces the first, still one row",
    saved.length === 1 && saved[0].classTeacherRemark === "Second remark." && saved[0].headTeacherComment === "Well done.",
  );

  const saveYear = (decision: string | null) =>
    prisma.$executeRaw`
      INSERT INTO "YearReportNote" ("id", "schoolId", "classId", "studentId", "decision", "headTeacherComment", "updatedById", "createdAt", "updatedAt")
      VALUES (${randomUUID()}, ${a.school.id}, ${a.physicalClass.id}, ${a.students[1].id}, ${decision}::"PromotionDecision", ${null}, ${user.id}, now(), now())
      ON CONFLICT ("classId", "studentId") DO UPDATE
        SET "decision" = EXCLUDED."decision", "headTeacherComment" = EXCLUDED."headTeacherComment",
            "updatedById" = EXCLUDED."updatedById", "updatedAt" = now()`;
  await saveYear("NOT_PROMOTED");
  await saveYear("PROMOTED");
  const yearSaved = await prisma.yearReportNote.findMany({ where: { classId: a.physicalClass.id, studentId: a.students[1].id } });
  ok("the year statement casts the decision and replaces it", yearSaved.length === 1 && yearSaved[0].decision === "PROMOTED");

  console.log("Deleting");
  await prisma.student.delete({ where: { id: a.students[0].id } });
  ok(
    "a note goes with its student",
    (await prisma.termReportNote.count({ where: { studentId: a.students[0].id } })) === 0,
  );
  await prisma.physicalClass.delete({ where: { id: a.physicalClass.id } });
  ok("and with its class", (await prisma.yearReportNote.count({ where: { classId: a.physicalClass.id } })) === 0);
} catch (error) {
  console.error(error);
  fail += 1;
} finally {
  await cleanup().catch((error) => {
    console.error("CLEANUP FAILED", error);
    fail += 1;
  });
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
