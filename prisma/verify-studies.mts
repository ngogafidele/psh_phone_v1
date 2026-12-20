/**
 * Data-layer checks for Studies: each subject belongs to one level.
 *
 * Runs against the real database, on two schools of its own: the CHECK on
 * level names, names and codes unique within a level (and the index names the
 * actions read to tell them apart), the same subject name allowed in another
 * level or school, the scoped writes the actions use, the per-level count
 * the Studies page shows, and a subject's teacher on its level
 * (`SubjectTeacher`): one current per year, ended rather than deleted, and
 * never another school's teacher or year.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-studies.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { Prisma, PrismaClient } from "../lib/generated/prisma/client.ts";
import {
  EmploymentType,
  Gender,
  SchoolType,
  StaffPosition,
} from "../lib/generated/prisma/enums.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-studies";
const ASSIGNER_EMAIL = "zz-verify-studies@verify.test";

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
  // Deleting the school cascades its subjects, staff, years and their
  // teachers; the assigning user goes after, being RESTRICT from those rows.
  await withRetry(() => prisma.school.deleteMany({ where: { slug: { startsWith: SLUG } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: ASSIGNER_EMAIL } }));
}

function year(schoolId: string) {
  return prisma.academicYear.create({
    data: {
      schoolId,
      name: "2026-2027",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2027-08-31"),
      isCurrent: true,
    },
  });
}

function teacher(schoolId: string, staffNumber: string) {
  return prisma.staffMember.create({
    data: {
      schoolId,
      staffNumber,
      name: `ZZ Verify Teacher ${staffNumber}`,
      gender: Gender.FEMALE,
      position: StaffPosition.TEACHER,
      employmentType: EmploymentType.FULL_TIME,
      hireDate: new Date("2025-01-06"),
    },
  });
}

function school(suffix: string, type: SchoolType) {
  return prisma.school.create({
    data: {
      name: `[verify-studies] ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      type,
      residency: "DAY",
      location: "Test",
      studentNumberPrefix: `ZZS${suffix.toUpperCase()}`,
    },
  });
}

try {
  await cleanup();

  const a = await school("a", SchoolType.SECONDARY);
  const b = await school("b", SchoolType.SECONDARY);

  const subject = (data: {
    schoolId?: string;
    level?: string;
    name?: string;
    code?: string | null;
    maxMarks?: number;
  }) => () =>
    prisma.subject.create({
      data: { schoolId: a.id, level: "Senior 1", name: "Mathematics", code: "MATH", maxMarks: 100, ...data },
    });

  // -------------------------------------------------------------------------
  console.log("Creating, as createSubjectAction does");

  const maths = await subject({})();
  ok("a subject is created at its level", maths.level === "Senior 1" && maths.schoolId === a.id);

  // -------------------------------------------------------------------------
  console.log("Levels");

  ok("a name that is no level is refused", (await rejected(subject({ level: "Senior 7" }))) !== null);
  ok("a lower-case level name is refused", (await rejected(subject({ level: "senior 2" }))) !== null);
  ok(
    "a subject cannot be written without a level",
    (await rejected(() =>
      prisma.$executeRaw`INSERT INTO "Subject" ("id", "schoolId", "name", "maxMarks", "updatedAt") VALUES ('zz-no-level', ${a.id}, 'No Level', 100, now())`,
    )) !== null,
  );
  ok("Nursery 1 is a level", (await rejected(subject({ level: "Nursery 1" }))) === null);
  ok("Level 4 is a level", (await rejected(subject({ level: "Level 4" }))) === null);

  // -------------------------------------------------------------------------
  console.log("Maximum marks");

  ok("a subject keeps its maximum marks", maths.maxMarks === 100);
  ok(
    "a subject cannot be written without a maximum",
    (await rejected(() =>
      prisma.$executeRaw`INSERT INTO "Subject" ("id", "schoolId", "level", "name", "updatedAt") VALUES ('zz-no-max', ${a.id}, 'Senior 3', 'No Max', now())`,
    )) !== null,
  );
  ok("a maximum of 0 is refused", (await rejected(subject({ level: "Senior 3", maxMarks: 0 }))) !== null);
  ok("a maximum over 1000 is refused", (await rejected(subject({ level: "Senior 3", maxMarks: 1001 }))) !== null);
  ok("1 and 1000 are allowed", (await rejected(subject({ level: "Senior 4", maxMarks: 1 }))) === null &&
    (await rejected(subject({ level: "Senior 5", maxMarks: 1000 }))) === null);

  const tables = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM information_schema.tables WHERE table_name = 'SubjectLevel'`;
  ok("the SubjectLevel table is gone", Number(tables[0]!.n) === 0);

  // -------------------------------------------------------------------------
  console.log("Unique within a level");

  const sameName = await rejected(subject({ code: "MATH2" }));
  // The actions tell a name clash from a code clash by these index names.
  ok(
    "a name is unique in its level, reported by index name",
    sameName === "P2002 Subject_schoolId_level_name_key",
    String(sameName),
  );

  const sameCode = await rejected(subject({ name: "Further Maths" }));
  ok(
    "a code is unique in its level, reported by index name",
    sameCode === "P2002 Subject_schoolId_level_code_key",
    String(sameCode),
  );

  ok(
    "the same name and code in another level is a different subject",
    (await rejected(subject({ level: "Senior 2" }))) === null,
  );
  ok(
    "another school may use the same name, code and level",
    (await rejected(subject({ schoolId: b.id }))) === null,
  );

  await subject({ name: "Art", code: null })();
  ok("many subjects in a level may have no code", (await rejected(subject({ name: "Music", code: null }))) === null);

  // -------------------------------------------------------------------------
  console.log("Editing and switching, as the actions do");

  const renamed = await prisma.subject.updateMany({
    where: { id: maths.id, schoolId: a.id },
    data: { name: "Mathematics I", code: "MATH1", maxMarks: 80 },
  });
  ok("an edit inside the school changes the subject", renamed.count === 1);
  ok(
    "an edit changes the maximum too",
    (await prisma.subject.findUniqueOrThrow({ where: { id: maths.id } })).maxMarks === 80,
  );

  const clash = await rejected(() =>
    prisma.subject.updateMany({ where: { id: maths.id, schoolId: a.id }, data: { name: "Art" } }),
  );
  ok(
    "renaming onto another subject of the level is refused by index name",
    clash === "P2002 Subject_schoolId_level_name_key",
    String(clash),
  );

  const { count: crossEdit } = await prisma.subject.updateMany({
    where: { id: maths.id, schoolId: b.id },
    data: { name: "Hijacked" },
  });
  ok("editing a subject through another school changes nothing", crossEdit === 0);

  const { count: crossToggle } = await prisma.subject.updateMany({
    where: { id: maths.id, schoolId: b.id },
    data: { isActive: false },
  });
  ok("switching a subject off through another school changes nothing", crossToggle === 0);

  await prisma.subject.updateMany({ where: { id: maths.id, schoolId: a.id }, data: { isActive: false } });

  // -------------------------------------------------------------------------
  console.log("Subjects per level, as the Studies page counts them");

  const counts = await prisma.subject.groupBy({
    by: ["level"],
    where: { schoolId: a.id, isActive: true },
    _count: { _all: true },
  });
  const at = (level: string) => counts.find((row) => row.level === level)?._count._all ?? 0;
  ok(
    "active subjects are counted at their own level only",
    at("Senior 1") === 2 && at("Senior 2") === 1 && at("Nursery 1") === 1 && at("Level 4") === 1,
    JSON.stringify(counts.map((row) => [row.level, row._count._all])),
  );

  // -------------------------------------------------------------------------
  console.log("A subject's teacher on its level");

  const assigner = await prisma.user.create({
    data: { email: ASSIGNER_EMAIL, name: "ZZ Verify Assigner", passwordHash: "unusable" },
  });
  const [yearA, yearB] = await Promise.all([year(a.id), year(b.id)]);
  const [first, second] = await Promise.all([teacher(a.id, "ZZS-T1"), teacher(a.id, "ZZS-T2")]);
  const outsider = await teacher(b.id, "ZZS-T3");

  const teach = (data: { staffMemberId?: string; academicYearId?: string; isActive?: boolean; endedAt?: Date | null }) => () =>
    prisma.subjectTeacher.create({
      data: {
        schoolId: a.id,
        subjectId: maths.id,
        staffMemberId: first.id,
        academicYearId: yearA.id,
        assignedById: assigner.id,
        ...data,
      },
    });

  const current = await teach({})();
  ok("a teacher is recorded for a subject and year", current.isActive && current.endedAt === null);

  const twoCurrent = await rejected(teach({ staffMemberId: second.id }));
  ok(
    "a second current teacher for the same subject and year is refused, by index name",
    twoCurrent === "P2002 SubjectTeacher_one_current",
    String(twoCurrent),
  );

  ok(
    "another school's staff member cannot teach it",
    (await rejected(teach({ staffMemberId: outsider.id }))) !== null,
  );
  ok(
    "another school's academic year cannot be used",
    (await rejected(teach({ academicYearId: yearB.id }))) !== null,
  );
  ok(
    "an ended row must say when it ended",
    (await rejected(teach({ staffMemberId: second.id, isActive: false, endedAt: null }))) !== null,
  );
  ok(
    "a current row cannot carry an end",
    (await rejected(teach({ staffMemberId: second.id, endedAt: new Date() }))) !== null,
  );

  // Changing the teacher, as setSubjectTeacher does: end, then record.
  await prisma.subjectTeacher.updateMany({
    where: { schoolId: a.id, subjectId: maths.id, academicYearId: yearA.id, isActive: true },
    data: { isActive: false, endedAt: new Date() },
  });
  const replacement = await rejected(teach({ staffMemberId: second.id }));
  ok("once the teacher is ended, another can be recorded", replacement === null, String(replacement));

  const rows = await prisma.subjectTeacher.findMany({
    where: { subjectId: maths.id },
    select: { staffMemberId: true, isActive: true },
  });
  ok(
    "the earlier teacher is kept as history, one current",
    rows.length === 2 &&
      rows.filter((row) => row.isActive).length === 1 &&
      rows.find((row) => row.isActive)?.staffMemberId === second.id,
    JSON.stringify(rows),
  );

  ok(
    "a subject with teachers cannot be deleted outright (RESTRICT)",
    (await rejected(() => prisma.subject.delete({ where: { id: maths.id } }))) !== null,
  );
} finally {
  await cleanup().catch((error) => {
    console.error(`CLEANUP FAILED — schools ${SLUG}-* may remain`, error);
    fail += 1;
  });
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
