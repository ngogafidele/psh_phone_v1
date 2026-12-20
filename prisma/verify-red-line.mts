/**
 * Data-layer checks for the discipline red line (`DisciplineSetting`,
 * 2026-11-28).
 *
 * Runs against the real database, on two schools and one user of its own: no
 * row means no red line; the save the action makes (an upsert on schoolId)
 * creates the row once, records who and when, and clears the line to NULL; one
 * row per school (and the index name); the CHECK on the range, 0 and 40
 * refused, 1 and 39 kept; RESTRICT on the user who changed it; the cascade
 * when a school goes; and who is below the line, worked out from real records
 * with `isBelowRedLine` as the pages do, following an edit at once.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-red-line.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { isBelowRedLine, pointsFromDeductions } from "../lib/discipline.ts";
import { Prisma, PrismaClient } from "../lib/generated/prisma/client.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-red-line";
const EMAIL = "zz-verify-red-line@sms.invalid";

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

  // Records hold the user and the violation by RESTRICT: they go first, then
  // the schools (settings, students, terms cascade), then the user.
  await withRetry(() => prisma.disciplineRecord.deleteMany({ where: { schoolId: { in: ids } } }));
  await withRetry(() => prisma.disciplineSetting.deleteMany({ where: { schoolId: { in: ids } } }));
  await withRetry(() => prisma.school.deleteMany({ where: { id: { in: ids } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: EMAIL } }));
}

function school(suffix: string) {
  return prisma.school.create({
    data: {
      name: `[verify-red-line] ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      type: "PRIMARY",
      residency: "DAY",
      location: "Test",
      studentNumberPrefix: `ZZR${suffix.toUpperCase()}`,
    },
  });
}

/** The read `getDisciplineSettings` makes. */
async function redLineOf(schoolId: string) {
  const row = await prisma.disciplineSetting.findUnique({ where: { schoolId } });
  return row?.redLine ?? null;
}

/** The write `setRedLineAction` makes. */
function save(schoolId: string, changedById: string, redLine: number | null) {
  return prisma.disciplineSetting.upsert({
    where: { schoolId },
    create: { schoolId, redLine, changedById },
    update: { redLine, changedById, changedAt: new Date() },
  });
}

await cleanup();

try {
  const a = await school("a");
  const b = await school("b");
  const user = await prisma.user.create({
    data: { email: EMAIL, name: "Verify Red Line", passwordHash: "x" },
  });

  // -------------------------------------------------------------------------
  console.log("Defaults");

  ok("a school with no row has no red line", (await redLineOf(a.id)) === null);

  // -------------------------------------------------------------------------
  console.log("Saving");

  const first = await save(a.id, user.id, 20);
  ok("the first save creates the row with the line", first.redLine === 20);
  ok("it records who changed it", first.changedById === user.id);
  ok("and when", Date.now() - first.changedAt.getTime() < 10 * 60_000);
  ok("another school still has none", (await redLineOf(b.id)) === null);

  const second = await save(a.id, user.id, 15);
  ok("a second save updates the same row", second.id === first.id && second.redLine === 15);
  ok("and moves the audit time on", second.changedAt.getTime() >= first.changedAt.getTime());
  ok("still one row for the school", (await prisma.disciplineSetting.count({ where: { schoolId: a.id } })) === 1);

  const cleared = await save(a.id, user.id, null);
  ok("switching it off keeps the row with a NULL line", cleared.id === first.id && cleared.redLine === null);
  ok("so the school reads as having no red line", (await redLineOf(a.id)) === null);

  // -------------------------------------------------------------------------
  console.log("Constraints");

  ok(
    "one row per school",
    (await rejected(() =>
      prisma.disciplineSetting.create({ data: { schoolId: a.id, redLine: 10, changedById: user.id } }),
    )) === "P2002 DisciplineSetting_schoolId_key",
  );

  for (const bad of [0, 40, -1]) {
    const result = await rejected(() => save(b.id, user.id, bad));
    ok(
      `a red line of ${bad} is refused by the CHECK`,
      result !== null && result.includes("DisciplineSetting_redLine_range"),
      result ?? "accepted",
    );
  }

  for (const good of [1, 39]) {
    ok(`a red line of ${good} is kept`, (await save(b.id, user.id, good)).redLine === good);
  }

  const restrict = await rejected(() => prisma.user.delete({ where: { id: user.id } }));
  ok(
    "the user who changed it cannot be deleted (RESTRICT)",
    restrict !== null,
    restrict ?? "deleted",
  );

  // -------------------------------------------------------------------------
  console.log("Who is below, from real records");

  await save(a.id, user.id, 20);
  const year = await prisma.academicYear.create({
    data: {
      schoolId: a.id,
      name: "2099-2100",
      startDate: new Date("2099-09-01T00:00:00Z"),
      endDate: new Date("2100-08-31T00:00:00Z"),
      isCurrent: true,
    },
  });
  const term = await prisma.term.create({
    data: {
      schoolId: a.id,
      academicYearId: year.id,
      name: "Term 1",
      sequence: 1,
      startDate: new Date("2099-09-01T00:00:00Z"),
      endDate: new Date("2099-12-20T00:00:00Z"),
      isCurrent: true,
    },
  });
  const violation = await prisma.violation.create({
    data: { schoolId: a.id, name: "Fighting", category: "BEHAVIOR", defaultDeduction: 10 },
  });
  const student = await prisma.student.create({
    data: {
      schoolId: a.id,
      studentNumber: "ZZRA20990001",
      name: "Verify Student",
      admissionDate: new Date("2099-09-01T00:00:00Z"),
      gender: "FEMALE",
    },
  });

  async function standing() {
    const sum = await prisma.disciplineRecord.aggregate({
      where: { schoolId: a.id, studentId: student.id, termId: term.id, deletedAt: null },
      _sum: { pointsDeducted: true },
    });
    const current = pointsFromDeductions(sum._sum.pointsDeducted ?? 0).current;
    return { current, below: isBelowRedLine(current, await redLineOf(a.id)) };
  }

  const record = (points: number) =>
    prisma.disciplineRecord.create({
      data: {
        schoolId: a.id,
        studentId: student.id,
        violationId: violation.id,
        termId: term.id,
        recordedById: user.id,
        pointsDeducted: points,
        occurredAt: new Date("2099-10-01T00:00:00Z"),
      },
    });

  await record(10);
  await record(10);
  let now = await standing();
  ok("20 points, on a line of 20, is not below", now.current === 20 && !now.below);

  const third = await record(1);
  now = await standing();
  ok("19 points is below", now.current === 19 && now.below);

  await prisma.disciplineRecord.update({ where: { id: third.id }, data: { pointsDeducted: 0 } });
  now = await standing();
  ok("an edit back to 0 lifts the student over the line at once", now.current === 20 && !now.below);

  await save(a.id, user.id, 25);
  now = await standing();
  ok("raising the line puts them below at once, with nothing written about them", now.below);

  // -------------------------------------------------------------------------
  console.log("Cascade");

  await prisma.disciplineRecord.deleteMany({ where: { schoolId: b.id } });
  await prisma.school.delete({ where: { id: b.id } });
  ok(
    "deleting a school deletes its settings",
    (await prisma.disciplineSetting.count({ where: { schoolId: b.id } })) === 0,
  );
} finally {
  await cleanup();
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
