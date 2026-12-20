/**
 * Data-layer checks for changing a school's classification
 * (`reclassifySchool`, lib/reclassify.ts — the exact code the action runs).
 *
 * On a school of its own: nothing is deleted without the school's name and
 * the counts that were shown; a stale confirmation is asked again; a
 * confirmed change deletes the classes and subjects at levels no longer
 * offered, with the classes' enrolments (current and ended) and the teaching
 * posts of both, and keeps the students, staff and other subjects; a change that
 * deletes nothing needs no confirmation, and kept classes get their section.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-reclassify.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import {
  EmploymentType,
  Gender,
  ResidencyType,
  SchoolCategory,
  SchoolSection,
  SchoolType,
  StaffAssignmentRole,
  StaffPosition,
} from "../lib/generated/prisma/enums.ts";
import { impactKey, reclassifySchool } from "../lib/reclassify.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-reclass";
const NAME = "ZZ Verify Reclass School";
const ASSIGNER_EMAIL = "zz-verify-reclass@verify.test";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

async function removeVerificationData() {
  for (let attempt = 1; ; attempt++) {
    try {
      const school = await prisma.school.findUnique({ where: { slug: SLUG }, select: { id: true } });

      if (school) {
        const where = { where: { schoolId: school.id } };
        await prisma.staffAssignment.deleteMany(where);
        // Its tests and marks go with it.
        await prisma.markSheet.deleteMany(where);
        await prisma.studentClassEnrollment.deleteMany(where);
        await prisma.physicalClass.deleteMany(where);
        await prisma.subjectTeacher.deleteMany(where);
        await prisma.subject.deleteMany(where);
        await prisma.staffMember.deleteMany(where);
        await prisma.student.deleteMany(where);
        await prisma.academicYear.deleteMany(where);
        await prisma.school.delete({ where: { id: school.id } });
      }
      await prisma.user.deleteMany({ where: { email: ASSIGNER_EMAIL } });
      return;
    } catch (error) {
      if (attempt >= 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
}

await removeVerificationData();

const general = (type: SchoolType | null, hasNursery = false) => ({
  category: SchoolCategory.GENERAL_EDUCATION,
  type,
  hasNursery,
});
const tvet = { category: SchoolCategory.TVET, type: null, hasNursery: false };

// --- A secondary school with classes, students, a teacher and subjects -----
const school = await prisma.school.create({
  data: {
    name: NAME,
    slug: SLUG,
    ...general(SchoolType.SECONDARY),
    residency: ResidencyType.DAY,
    location: "Nowhere",
    studentNumberPrefix: "ZZR",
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
const classOf = (name: string, level: string) =>
  prisma.physicalClass.create({
    data: { schoolId: school.id, academicYearId: year.id, name, level, capacity: 40 },
  });
const s1 = await classOf("ZZ Senior 1 A", "Senior 1");
const s2 = await classOf("ZZ Senior 2 A", "Senior 2");

const student = await prisma.student.create({
  data: {
    schoolId: school.id,
    studentNumber: "ZZR20260001",
    name: "ZZ Verify Student",
    admissionDate: new Date("2026-09-01"),
  },
});
// One ended enrolment (history) and one current.
await prisma.studentClassEnrollment.create({
  data: {
    schoolId: school.id,
    studentId: student.id,
    classId: s2.id,
    academicYearId: year.id,
    isActive: false,
    endedAt: new Date(),
  },
});
await prisma.studentClassEnrollment.create({
  data: { schoolId: school.id, studentId: student.id, classId: s1.id, academicYearId: year.id },
});

const teacher = await prisma.staffMember.create({
  data: {
    schoolId: school.id,
    staffNumber: "ZZR-STF-0001",
    name: "ZZ Verify Teacher",
    gender: Gender.FEMALE,
    position: StaffPosition.TEACHER,
    employmentType: EmploymentType.FULL_TIME,
    hireDate: new Date("2026-09-01"),
  },
});
await prisma.staffAssignment.create({
  data: {
    schoolId: school.id,
    staffMemberId: teacher.id,
    classId: s1.id,
    academicYearId: year.id,
    role: StaffAssignmentRole.CLASS_TEACHER,
  },
});

// Each subject belongs to one level: two at levels TVET does not offer, and
// one at Level 4 (as far as the database is concerned) that must survive.
const subjectAt = (level: string) =>
  prisma.subject.create({ data: { schoolId: school.id, level, name: "ZZ Mathematics", maxMarks: 100 } });
const senior1Maths = await subjectAt("Senior 1");
await subjectAt("Senior 2");
const level4 = await subjectAt("Level 4");

// The kept subject has a teacher on its level; it stays with the subject.
const assigner = await prisma.user.create({
  data: { email: ASSIGNER_EMAIL, name: "ZZ Verify Assigner", passwordHash: "unusable" },
});
await prisma.subjectTeacher.create({
  data: {
    schoolId: school.id,
    subjectId: level4.id,
    staffMemberId: teacher.id,
    academicYearId: year.id,
    assignedById: assigner.id,
  },
});
const level4Teachers = () => prisma.subjectTeacher.count({ where: { subjectId: level4.id } });

// A post for a doomed subject in a doomed class: counted once, and deleted
// before the subject, which RESTRICT would otherwise refuse.
await prisma.staffAssignment.create({
  data: {
    schoolId: school.id,
    staffMemberId: teacher.id,
    classId: s1.id,
    academicYearId: year.id,
    subjectId: senior1Maths.id,
    subjectSchoolId: school.id,
    role: StaffAssignmentRole.SUBJECT_TEACHER,
  },
});

// A mark in the doomed Senior 1 class, on its doomed subject's sheet: counted,
// and deleted with its sheet before the subject (RESTRICT).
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
const sheet = await prisma.markSheet.create({
  data: {
    schoolId: school.id,
    classId: s1.id,
    subjectId: senior1Maths.id,
    termId: term.id,
    maxMarks: 100,
    catPercent: 50,
    createdById: assigner.id,
  },
});
const cat = await prisma.assessment.create({
  data: { schoolId: school.id, sheetId: sheet.id, kind: "CAT", title: "CAT 1", maxScore: 20, createdById: assigner.id },
});
await prisma.mark.create({
  data: {
    schoolId: school.id,
    assessmentId: cat.id,
    studentId: student.id,
    score: 15,
    recordedById: assigner.id,
    updatedById: assigner.id,
  },
});

const counts = async () => ({
  classes: await prisma.physicalClass.count({ where: { schoolId: school.id } }),
  enrollments: await prisma.studentClassEnrollment.count({ where: { schoolId: school.id } }),
  assignments: await prisma.staffAssignment.count({ where: { schoolId: school.id } }),
  subjects: await prisma.subject.count({ where: { schoolId: school.id, level: { startsWith: "Senior" } } }),
  marks: await prisma.mark.count({ where: { schoolId: school.id } }),
  trades: await prisma.trade.count({ where: { schoolId: school.id } }),
});
// Going to TVET keeps trades (there are none); leaving TVET is checked in
// verify-trades.mts.
const expected = { classes: 2, enrollments: 2, assignments: 2, subjects: 2, marks: 1, trades: 0 };

console.log("\nNothing is deleted without confirmation");

const first = await reclassifySchool(prisma, { schoolId: school.id, classification: tvet });
ok(
  "the first call reports what would be deleted",
  !first.ok && first.reason === "confirm" && impactKey(first.impact) === impactKey(expected),
  JSON.stringify(!first.ok && first.reason === "confirm" ? first.impact : first),
);
ok("…and deletes nothing", JSON.stringify(await counts()) === JSON.stringify(expected));
ok(
  "…and leaves the classification",
  (await prisma.school.findUniqueOrThrow({ where: { id: school.id } })).category ===
    SchoolCategory.GENERAL_EDUCATION,
);

const wrongName = await reclassifySchool(prisma, {
  schoolId: school.id,
  classification: tvet,
  confirmName: "Some Other School",
  confirmedImpact: impactKey(expected),
});
ok("the wrong name is asked again", !wrongName.ok && wrongName.reason === "confirm");

const stale = await reclassifySchool(prisma, {
  schoolId: school.id,
  classification: tvet,
  confirmName: NAME,
  confirmedImpact: "9,9,9,9,9,9",
});
ok("counts other than the real ones are asked again", !stale.ok && stale.reason === "confirm");
ok("…still nothing deleted", JSON.stringify(await counts()) === JSON.stringify(expected));

console.log("\nA confirmed change");

const done = await reclassifySchool(prisma, {
  schoolId: school.id,
  classification: tvet,
  confirmName: `  ${NAME.toUpperCase()} `,
  confirmedImpact: impactKey(expected),
});
ok("is made (name matched ignoring case and spaces)", done.ok, JSON.stringify(done));
ok("reports what it deleted", done.ok && impactKey(done.deleted) === impactKey(expected));

const after = await prisma.school.findUniqueOrThrow({ where: { id: school.id } });
ok("the school is TVET, with no type", after.category === SchoolCategory.TVET && after.type === null);
ok(
  "its classes, their enrolments (current and ended), teaching posts, subjects and marks are gone",
  JSON.stringify(await counts()) ===
    JSON.stringify({ classes: 0, enrollments: 0, assignments: 0, subjects: 0, marks: 0, trades: 0 }),
);
ok("…and the mark sheet with its tests", (await prisma.markSheet.count({ where: { schoolId: school.id } })) === 0 &&
  (await prisma.assessment.count({ where: { schoolId: school.id } })) === 0);
ok("the student is kept", (await prisma.student.count({ where: { id: student.id } })) === 1);
ok("the teacher is kept", (await prisma.staffMember.count({ where: { id: teacher.id } })) === 1);
ok("a subject at a level still offered is kept", (await prisma.subject.count({ where: { id: level4.id } })) === 1);
ok("…with its teacher on the level", (await level4Teachers()) === 1);

console.log("\nA subject alone");

const primaryAsked = await reclassifySchool(prisma, {
  schoolId: school.id,
  classification: general(SchoolType.PRIMARY),
});
ok(
  "leaving Level 4 asks to delete its subject and its teacher there, with nothing else",
  !primaryAsked.ok &&
    primaryAsked.reason === "confirm" &&
    impactKey(primaryAsked.impact) ===
      impactKey({ classes: 0, enrollments: 0, assignments: 1, subjects: 1, marks: 0, trades: 0 }),
  JSON.stringify(!primaryAsked.ok && primaryAsked.reason === "confirm" ? primaryAsked.impact : primaryAsked),
);
const toPrimary = await reclassifySchool(prisma, {
  schoolId: school.id,
  classification: general(SchoolType.PRIMARY),
  confirmName: NAME,
  confirmedImpact: "0,0,1,1,0,0",
});
ok(
  "once confirmed, the subject and its teacher row are gone",
  toPrimary.ok &&
    (await prisma.subject.count({ where: { id: level4.id } })) === 0 &&
    (await level4Teachers()) === 0,
  JSON.stringify(toPrimary),
);

console.log("\nA change that deletes nothing");

const p3 = await classOf("ZZ Primary 3 A", "Primary 3");
ok("a class in a one-section school has no section", p3.section === null);

const addNursery = await reclassifySchool(prisma, {
  schoolId: school.id,
  classification: general(SchoolType.PRIMARY, true),
});
ok("adding Nursery deletes nothing and needs no confirmation", addNursery.ok);
const keptP3 = await prisma.physicalClass.findUnique({ where: { id: p3.id } });
ok("the Primary class is kept", keptP3 !== null);
ok(
  "and now carries its section, the school running two",
  keptP3?.section === SchoolSection.PRIMARY,
  String(keptP3?.section),
);

console.log("\nCleaning up");
await removeVerificationData();
ok("verification data removed", (await prisma.school.count({ where: { slug: SLUG } })) === 0);

console.log(`\n${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
