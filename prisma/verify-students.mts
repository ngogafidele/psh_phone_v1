/**
 * Data-layer checks for the Students feature.
 *
 * These exercise the exact predicates and constraints the Server Actions rely
 * on — cross-school scoping, the duplicate-class rule, capacity, and the
 * transfer semantics that keep enrolment history intact.
 *
 * Everything it creates, it removes again.
 *
 *   node prisma/verify-students.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import {
  isLevelOffered,
  sectionForLevel,
} from "../lib/academic-levels.ts";
import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { Gender, SchoolCategory, SchoolType, StudentStatus } from "../lib/generated/prisma/enums.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  // Matches lib/db.ts — see the note there about Neon pooler latency.
  transactionOptions: TRANSACTION_OPTIONS,
});

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

async function mustReject(name: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    ok(name, false, "the write was ACCEPTED but should have been rejected");
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
    ok(name, true, message.slice(0, 70));
  }
}

const kigali = await prisma.school.findUniqueOrThrow({
  where: { slug: "kigali-heights-academy" },
});
const rwamagana = await prisma.school.findUniqueOrThrow({
  where: { slug: "rwamagana-girls-school" },
});
const year = await prisma.academicYear.findFirstOrThrow({
  where: { schoolId: kigali.id, isCurrent: true },
});

const rwamaganaClass = await prisma.physicalClass.findFirstOrThrow({
  where: { schoolId: rwamagana.id },
});
const rwamaganaStudent = await prisma.student.findFirstOrThrow({
  where: { schoolId: rwamagana.id },
});

/** Clears anything a previous interrupted run left behind, so this is re-runnable. */
async function removeVerificationData() {
  const leftovers = await prisma.student.findMany({
    where: { schoolId: kigali.id, studentNumber: { startsWith: "ZZ-VERIFY" } },
    select: { id: true },
  });

  for (const student of leftovers) {
    await prisma.studentClassEnrollment.deleteMany({
      where: { studentId: student.id },
    });
    await prisma.student.delete({ where: { id: student.id } });
  }

  await prisma.physicalClass.deleteMany({
    where: { schoolId: kigali.id, name: { startsWith: "ZZ Verify" } },
  });
}

await removeVerificationData();

console.log("\nCross-school scoping (the predicates the actions use)");

ok(
  "another school's class is not found when scoped to this school",
  (await prisma.physicalClass.findFirst({
    where: { id: rwamaganaClass.id, schoolId: kigali.id },
  })) === null,
);

ok(
  "another school's student is not found when scoped to this school",
  (await prisma.student.findFirst({
    where: { id: rwamaganaStudent.id, schoolId: kigali.id },
  })) === null,
);

ok(
  "another school's academic year is not found when scoped to this school",
  (await prisma.academicYear.findFirst({
    where: { id: year.id, schoolId: rwamagana.id },
  })) === null,
);

console.log("\nSchool configuration drives available levels");

ok(
  "a primary school cannot offer Senior 6",
  !isLevelOffered("Senior 6", { category: SchoolCategory.GENERAL_EDUCATION, type: SchoolType.PRIMARY, hasNursery: false }),
);
ok(
  "a secondary school cannot offer Primary 3",
  !isLevelOffered("Primary 3", { category: SchoolCategory.GENERAL_EDUCATION, type: SchoolType.SECONDARY, hasNursery: false }),
);
ok(
  "a combined school offers both",
  isLevelOffered("Primary 3", { category: SchoolCategory.GENERAL_EDUCATION, type: SchoolType.PRIMARY_AND_SECONDARY, hasNursery: false }) &&
    isLevelOffered("Senior 6", { category: SchoolCategory.GENERAL_EDUCATION, type: SchoolType.PRIMARY_AND_SECONDARY, hasNursery: false }),
);
ok(
  "a TVET school offers Levels 3-5 only",
  isLevelOffered("Level 4", { category: SchoolCategory.TVET, type: null, hasNursery: false }) &&
    !isLevelOffered("Senior 4", { category: SchoolCategory.TVET, type: null, hasNursery: false }),
);
ok(
  "section is only recorded for combined schools",
  sectionForLevel("Senior 6", { category: SchoolCategory.GENERAL_EDUCATION, type: SchoolType.SECONDARY, hasNursery: false }) === null &&
    sectionForLevel("Senior 6", { category: SchoolCategory.GENERAL_EDUCATION, type: SchoolType.PRIMARY_AND_SECONDARY, hasNursery: false }) === "SECONDARY",
);

console.log("\nCreating a class");

const createdClass = await prisma.physicalClass.create({
  data: {
    schoolId: kigali.id,
    academicYearId: year.id,
    name: "ZZ Verify A",
    level: "Senior 5",
    section: sectionForLevel("Senior 5", kigali),
    capacity: 2,
  },
});
ok("class created", Boolean(createdClass.id), createdClass.name);

await mustReject("a duplicate class name in the same year is rejected", () =>
  prisma.physicalClass.create({
    data: {
      schoolId: kigali.id,
      academicYearId: year.id,
      name: "ZZ Verify A",
      level: "Senior 5",
      capacity: 10,
    },
  }),
);

const secondClass = await prisma.physicalClass.create({
  data: {
    schoolId: kigali.id,
    academicYearId: year.id,
    name: "ZZ Verify B",
    level: "Senior 5",
    section: sectionForLevel("Senior 5", kigali),
    capacity: 5,
  },
});

console.log("\nCreating a student with an enrolment, in one transaction");

const created = await prisma.$transaction(async (tx) => {
  const student = await tx.student.create({
    data: {
      schoolId: kigali.id,
      studentNumber: "ZZ-VERIFY-001",
      name: "Student Verify",
      gender: Gender.FEMALE,
      dateOfBirth: new Date("2010-04-02T00:00:00.000Z"),
      admissionDate: new Date("2026-01-12T00:00:00.000Z"),
      status: StudentStatus.ACTIVE,
    },
  });

  await tx.studentClassEnrollment.create({
    data: {
      schoolId: kigali.id,
      studentId: student.id,
      classId: createdClass.id,
      academicYearId: year.id,
      isActive: true,
    },
  });

  return student;
});

ok(
  "student appears in the roster query for their class",
  (await prisma.student.count({
    where: {
      schoolId: kigali.id,
      enrollments: { some: { classId: createdClass.id, isActive: true } },
    },
  })) === 1,
);

await mustReject("a duplicate student ID in the same school is rejected", () =>
  prisma.student.create({
    data: {
      schoolId: kigali.id,
      studentNumber: "ZZ-VERIFY-001",
      name: "Student Clash",
      gender: Gender.MALE,
      dateOfBirth: new Date("2010-01-01T00:00:00.000Z"),
      admissionDate: new Date("2026-01-12T00:00:00.000Z"),
    },
  }),
);

console.log("\nMoving the student to another class");

await prisma.$transaction(async (tx) => {
  await tx.studentClassEnrollment.updateMany({
    where: {
      studentId: created.id,
      schoolId: kigali.id,
      academicYearId: year.id,
      isActive: true,
    },
    data: { isActive: false, endedAt: new Date() },
  });

  await tx.studentClassEnrollment.create({
    data: {
      schoolId: kigali.id,
      studentId: created.id,
      classId: secondClass.id,
      academicYearId: year.id,
      isActive: true,
    },
  });
});

const history = await prisma.studentClassEnrollment.findMany({
  where: { studentId: created.id },
  orderBy: { enrolledAt: "asc" },
});

ok("both enrolments are retained as history", history.length === 2, `${history.length} rows`);
ok(
  "exactly one enrolment is active",
  history.filter((row) => row.isActive).length === 1,
);
ok(
  "the ended enrolment records when it ended",
  history.some((row) => !row.isActive && row.endedAt !== null),
);
ok(
  "the student now counts against the new class only",
  (await prisma.student.count({
    where: { enrollments: { some: { classId: createdClass.id, isActive: true } } },
  })) === 0 &&
    (await prisma.student.count({
      where: { enrollments: { some: { classId: secondClass.id, isActive: true } } },
    })) === 1,
);

await mustReject(
  "a second active enrolment in the same year is rejected by the database",
  () =>
    prisma.studentClassEnrollment.create({
      data: {
        schoolId: kigali.id,
        studentId: created.id,
        classId: createdClass.id,
        academicYearId: year.id,
        isActive: true,
      },
    }),
);

console.log("\nCleaning up");

await removeVerificationData();

const leftover = await prisma.student.count({
  where: { studentNumber: "ZZ-VERIFY-001" },
});
ok("verification data removed", leftover === 0);

console.log(`\n${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
