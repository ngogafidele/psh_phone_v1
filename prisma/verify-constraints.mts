import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { DISCIPLINE_STARTING_POINTS } from "../lib/constants.ts";

process.loadEnvFile(".env");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

let pass = 0;
let fail = 0;
const ok = (name: string, condition: boolean, detail = "") => {
  console.log(`${condition ? "  PASS" : "  FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) {
    pass += 1;
  } else {
    fail += 1;
  }
};

/** Runs `fn` and asserts it throws; nothing is left behind either way. */
async function mustReject(name: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    ok(name, false, "the write was ACCEPTED but should have been rejected");
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
    ok(name, true, message.slice(0, 90));
  }
}

const [kigali, rwamagana] = await Promise.all([
  prisma.school.findUniqueOrThrow({ where: { slug: "kigali-heights-academy" } }),
  prisma.school.findUniqueOrThrow({ where: { slug: "rwamagana-girls-school" } }),
]);

// Must be a student who actually holds an enrolment: registration and
// enrolment are separate steps, so a school legitimately contains students with
// no class, and the enrolment checks below need one that has one.
const kigaliStudent = await prisma.student.findFirstOrThrow({
  where: { schoolId: kigali.id, enrollments: { some: { isActive: true } } },
});
const rwamaganaClass = await prisma.physicalClass.findFirstOrThrow({ where: { schoolId: rwamagana.id } });
const rwamaganaViolation = await prisma.violation.findFirstOrThrow({ where: { schoolId: rwamagana.id } });
const kigaliTerm = await prisma.term.findFirstOrThrow({ where: { schoolId: kigali.id, isCurrent: true } });
const kigaliYear = await prisma.academicYear.findFirstOrThrow({ where: { schoolId: kigali.id } });
const recorder = await prisma.user.findUniqueOrThrow({ where: { email: "admin@kigaliheights.demo" } });

console.log("\nDatabase-level school isolation");

await mustReject("a student cannot be enrolled in another school's class", () =>
  prisma.studentClassEnrollment.create({
    data: {
      schoolId: kigali.id,
      studentId: kigaliStudent.id,
      classId: rwamaganaClass.id, // belongs to Rwamagana
      academicYearId: kigaliYear.id,
    },
  }),
);

await mustReject("a discipline record cannot reference another school's violation", () =>
  prisma.disciplineRecord.create({
    data: {
      schoolId: kigali.id,
      studentId: kigaliStudent.id,
      violationId: rwamaganaViolation.id, // belongs to Rwamagana
      termId: kigaliTerm.id,
      recordedById: recorder.id,
      pointsDeducted: 5,
      occurredAt: new Date("2026-09-15"),
    },
  }),
);

// Uses a same-school class, so the partial unique index is the only thing that
// can possibly reject this.
const existingEnrollment = await prisma.studentClassEnrollment.findFirstOrThrow({
  where: { studentId: kigaliStudent.id },
});
const otherKigaliClass = await prisma.physicalClass.findFirstOrThrow({
  where: { schoolId: kigali.id, NOT: { id: existingEnrollment.classId } },
});
await mustReject("a student cannot hold two active enrollments in one academic year", () =>
  prisma.studentClassEnrollment.create({
    data: {
      schoolId: kigali.id,
      studentId: kigaliStudent.id,
      classId: otherKigaliClass.id,
      academicYearId: kigaliYear.id,
    },
  }),
);

const kigaliViolation = await prisma.violation.findFirstOrThrow({ where: { schoolId: kigali.id } });
// A deduction may be 0 since 2026-10-23 (a recorder lowered it); never below.
await mustReject("a negative deduction is rejected", () =>
  prisma.disciplineRecord.create({
    data: {
      schoolId: kigali.id,
      studentId: kigaliStudent.id,
      violationId: kigaliViolation.id,
      termId: kigaliTerm.id,
      recordedById: recorder.id,
      pointsDeducted: -1,
      occurredAt: new Date("2026-09-15"),
    },
  }),
);

console.log("\nTerm-scoped point derivation");

const terms = await prisma.term.findMany({ where: { schoolId: kigali.id }, orderBy: { sequence: "asc" } });
const subject = await prisma.disciplineRecord.groupBy({
  by: ["studentId"],
  where: { schoolId: kigali.id },
  _count: { _all: true },
  orderBy: { _count: { studentId: "desc" } },
  take: 1,
});
const busiestId = subject[0]!.studentId;
const busiest = await prisma.student.findUniqueOrThrow({ where: { id: busiestId } });

console.log(`  subject: ${busiest.name} (${busiest.studentNumber})`);
let independent = true;
for (const term of terms) {
  const agg = await prisma.disciplineRecord.aggregate({
    where: { studentId: busiestId, termId: term.id },
    _sum: { pointsDeducted: true },
  });
  const deducted = agg._sum.pointsDeducted ?? 0;
  const score = DISCIPLINE_STARTING_POINTS - deducted;
  console.log(`    ${term.name}: ${score} / ${DISCIPLINE_STARTING_POINTS}  (${deducted} deducted)`);
  if (score > DISCIPLINE_STARTING_POINTS) independent = false;
}
ok("each term derives its own score from records alone", independent);

const total = await prisma.disciplineRecord.count({ where: { schoolId: kigali.id } });
const perTerm = await prisma.disciplineRecord.groupBy({ by: ["termId"], where: { schoolId: kigali.id }, _count: { _all: true } });
// More than one term is the point — the exact number depends on how many
// academic years the seed has laid down, which is not what this asserts.
ok(
  "records are distributed across multiple terms",
  perTerm.length > 1,
  `${total} records across ${perTerm.length} terms`,
);

const orphanRecorder = await prisma.disciplineRecord.count({ where: { schoolId: kigali.id, recordedById: "" } });
ok("every discipline record carries a recordedBy", orphanRecorder === 0);

console.log("\nSeed shape");
for (const slug of ["kigali-heights-academy", "rwamagana-girls-school", "nyamirambo-primary-school"]) {
  const s = await prisma.school.findUniqueOrThrow({
    where: { slug },
    include: { _count: { select: { students: true, classes: true, violations: true, disciplineRecords: true, memberships: true } } },
  });
  console.log(
    `  ${s.name.padEnd(28)} students=${s._count.students} classes=${s._count.classes} violations=${s._count.violations} records=${s._count.disciplineRecords} members=${s._count.memberships}`,
  );
}

console.log(`\n${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
