/**
 * Data-layer checks for deleting a class (2026-12-11, lib/class-delete.ts; no
 * migration). Runs the exact code the action runs.
 *
 * Deleting asks first, always, with the counts; it acts only on the class's
 * name (case and outer spaces aside) and those same counts, and asks again if
 * they moved. A finished year's class is refused; the current year's and a
 * later year's are not. It deletes the class with its enrolments (current and
 * ended), mark sheets and marks, report-card notes, re-assessments, teaching
 * posts, lessons and whole-class discipline entries; it keeps the students,
 * their discipline records and points, the subjects, the staff, the other
 * classes, and the users who recorded things. Another school's class is not
 * found.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-class-delete.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { classImpactKey, deleteClass } from "../lib/class-delete.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { ResidencyType, SchoolCategory, SchoolType } from "../lib/generated/prisma/enums.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-class-delete";
const USER_EMAIL = "zz-verify-class-delete@sms.demo";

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
  // RESTRICT from Subject, Violation, Term and the user: these go before the schools.
  await withRetry(() => prisma.staffAssignment.deleteMany(schools));
  await withRetry(() => prisma.markSheet.deleteMany(schools));
  await withRetry(() => prisma.timetableEntry.deleteMany(schools));
  await withRetry(() => prisma.termReportNote.deleteMany(schools));
  await withRetry(() => prisma.disciplineRecord.deleteMany(schools));
  await withRetry(() => prisma.disciplineClassDeduction.deleteMany(schools));
  await withRetry(() => prisma.school.deleteMany({ where: { slug: { startsWith: SLUG } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: USER_EMAIL } }));
}

async function makeSchool(suffix: string) {
  return prisma.school.create({
    data: {
      name: `[verify-class-delete] ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      category: SchoolCategory.GENERAL_EDUCATION,
      type: SchoolType.SECONDARY,
      hasNursery: false,
      residency: ResidencyType.DAY,
      location: "Test",
      studentNumberPrefix: `ZZC${suffix.toUpperCase()}`,
    },
  });
}

await cleanup();

try {
  const user = await prisma.user.create({
    data: { email: USER_EMAIL, name: "ZZ Verify Admin", passwordHash: "unusable" },
  });

  const a = await makeSchool("a");
  const b = await makeSchool("b");
  const schoolId = a.id;

  const yearOf = (inSchool: string, name: string, start: string, end: string, isCurrent: boolean) =>
    prisma.academicYear.create({
      data: { schoolId: inSchool, name, startDate: new Date(start), endDate: new Date(end), isCurrent },
    });
  const pastYear = await yearOf(schoolId, "2025-2026", "2025-09-01", "2026-08-31", false);
  const year = await yearOf(schoolId, "2026-2027", "2026-09-01", "2027-08-31", true);
  const nextYear = await yearOf(schoolId, "2027-2028", "2027-09-01", "2028-08-31", false);
  const bYear = await yearOf(b.id, "2026-2027", "2026-09-01", "2027-08-31", true);
  const term = await prisma.term.create({
    data: {
      schoolId,
      academicYearId: year.id,
      name: "Term 1",
      sequence: 1,
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-18"),
    },
  });

  const classOf = (inSchool: string, academicYearId: string, name: string) =>
    prisma.physicalClass.create({
      data: { schoolId: inSchool, academicYearId, name, level: "Senior 2", capacity: 40 },
    });
  const s2a = await classOf(schoolId, year.id, "S2 A");
  const s2b = await classOf(schoolId, year.id, "S2 B");
  const pastClass = await classOf(schoolId, pastYear.id, "S1 A");
  const nextClass = await classOf(schoolId, nextYear.id, "S3 A");
  const othersClass = await classOf(b.id, bYear.id, "S2 A");

  const subject = await prisma.subject.create({ data: { schoolId, level: "Senior 2", name: "Physics", maxMarks: 100 } });
  const studentOf = (number: string, name: string) =>
    prisma.student.create({
      data: { schoolId, studentNumber: number, name, admissionDate: new Date("2026-09-01") },
    });
  const stays = await studentOf("ZZCA20260001", "ZZ Stays");
  const moved = await studentOf("ZZCA20260002", "ZZ Moved");

  await prisma.studentClassEnrollment.create({
    data: { schoolId, studentId: stays.id, classId: s2a.id, academicYearId: year.id },
  });
  // Moved from S2 A to S2 B: an ended enrolment in S2 A, a current one in S2 B.
  await prisma.studentClassEnrollment.create({
    data: {
      schoolId,
      studentId: moved.id,
      classId: s2a.id,
      academicYearId: year.id,
      isActive: false,
      endedAt: new Date("2026-10-01"),
    },
  });
  await prisma.studentClassEnrollment.create({
    data: { schoolId, studentId: moved.id, classId: s2b.id, academicYearId: year.id },
  });

  const teacher = await prisma.staffMember.create({
    data: {
      schoolId,
      staffNumber: "ZZC-STF-0001",
      name: "ZZ Verify Teacher",
      gender: "FEMALE",
      position: "TEACHER",
      employmentType: "FULL_TIME",
      hireDate: new Date("2020-01-01T00:00:00Z"),
    },
  });
  await prisma.staffAssignment.create({
    data: { schoolId, staffMemberId: teacher.id, classId: s2a.id, academicYearId: year.id, subjectId: subject.id, subjectSchoolId: schoolId },
  });
  await prisma.staffAssignment.create({
    data: { schoolId, staffMemberId: teacher.id, classId: s2b.id, academicYearId: year.id, subjectId: subject.id, subjectSchoolId: schoolId },
  });

  const sheet = await prisma.markSheet.create({
    data: { schoolId, classId: s2a.id, subjectId: subject.id, termId: term.id, maxMarks: 100, catPercent: 50, createdById: user.id },
  });
  const test = await prisma.assessment.create({
    data: { schoolId, sheetId: sheet.id, kind: "CAT", title: "CAT 1", maxScore: 20, createdById: user.id },
  });
  await prisma.mark.create({
    data: { schoolId, assessmentId: test.id, studentId: stays.id, score: 15, recordedById: user.id, updatedById: user.id },
  });
  await prisma.termReportNote.create({
    data: { schoolId, classId: s2a.id, termId: term.id, studentId: stays.id, classTeacherRemark: "Good work.", updatedById: user.id },
  });
  await prisma.timetableEntry.create({
    data: {
      schoolId,
      academicYearId: year.id,
      classId: s2a.id,
      weekday: 1,
      period: 1,
      startMinute: 450,
      endMinute: 500,
      subjectId: subject.id,
      createdById: user.id,
      updatedById: user.id,
    },
  });

  // A whole-class discipline entry, with the student's record pointing at it.
  const violation = await prisma.violation.create({
    data: { schoolId, name: "ZZ Noise", category: "BEHAVIOR", defaultDeduction: 2 },
  });
  const deduction = await prisma.disciplineClassDeduction.create({
    data: { schoolId, classId: s2a.id, recordedById: user.id },
  });
  const record = await prisma.disciplineRecord.create({
    data: {
      schoolId,
      studentId: stays.id,
      violationId: violation.id,
      termId: term.id,
      recordedById: user.id,
      pointsDeducted: 2,
      occurredAt: new Date("2026-10-02"),
      classDeductionId: deduction.id,
      classDeductionSchoolId: schoolId,
    },
  });

  // -------------------------------------------------------------------------
  console.log("\nAsking first");

  const asked = await deleteClass(prisma, { schoolId, classId: s2a.id });
  const impact = !asked.ok && asked.reason === "confirm" ? asked.impact : null;
  ok(
    "the first call deletes nothing and counts what would go",
    impact !== null &&
      impact.students === 1 &&
      impact.pastEnrollments === 1 &&
      impact.marks === 1 &&
      impact.reportNotes === 1 &&
      impact.reassessments === 0 &&
      impact.assignments === 1 &&
      impact.lessons === 1 &&
      impact.classDeductions === 1,
    JSON.stringify(impact),
  );
  ok("and the class is still there", (await prisma.physicalClass.count({ where: { id: s2a.id } })) === 1);

  const key = impact ? classImpactKey(impact) : "";
  const wrongName = await deleteClass(prisma, { schoolId, classId: s2a.id, confirmName: "S2 B", confirmedImpact: key });
  ok("a wrong name is asked again", !wrongName.ok && wrongName.reason === "confirm");

  // A student enrolled after the person looked: the counts they saw are stale.
  const late = await studentOf("ZZCA20260003", "ZZ Late");
  await prisma.studentClassEnrollment.create({
    data: { schoolId, studentId: late.id, classId: s2a.id, academicYearId: year.id },
  });
  const movedOn = await deleteClass(prisma, { schoolId, classId: s2a.id, confirmName: "S2 A", confirmedImpact: key });
  const movedImpact = !movedOn.ok && movedOn.reason === "confirm" ? movedOn.impact : null;
  ok(
    "a student enrolled since is asked again, with the new count",
    movedImpact?.students === 2 && (await prisma.physicalClass.count({ where: { id: s2a.id } })) === 1,
  );

  const foreign = await deleteClass(prisma, { schoolId, classId: othersClass.id });
  ok("another school's class is not found from this school", !foreign.ok && foreign.reason === "not-found");

  // -------------------------------------------------------------------------
  console.log("\nWhich years");

  const past = await deleteClass(prisma, { schoolId, classId: pastClass.id, confirmName: "S1 A", confirmedImpact: "0,0,0,0,0,0,0,0" });
  ok(
    "a finished year's class is refused, even when confirmed",
    !past.ok && past.reason === "past-year" && (await prisma.physicalClass.count({ where: { id: pastClass.id } })) === 1,
  );
  const next = await deleteClass(prisma, { schoolId, classId: nextClass.id });
  ok("a later year's class may be deleted (it is asked)", !next.ok && next.reason === "confirm");

  // -------------------------------------------------------------------------
  console.log("\nDeleting");

  const done = await deleteClass(prisma, {
    schoolId,
    classId: s2a.id,
    confirmName: "  s2 a ",
    confirmedImpact: movedImpact ? classImpactKey(movedImpact) : "",
  });
  ok("the name, case and outer spaces aside, and the same counts delete it", done.ok, JSON.stringify(done));
  ok("the class is gone", (await prisma.physicalClass.count({ where: { id: s2a.id } })) === 0);
  ok(
    "with every enrolment in it, current and ended",
    (await prisma.studentClassEnrollment.count({ where: { classId: s2a.id } })) === 0,
  );
  ok(
    "its mark sheet, test and mark",
    (await prisma.markSheet.count({ where: { id: sheet.id } })) === 0 &&
      (await prisma.mark.count({ where: { assessmentId: test.id } })) === 0,
  );
  ok("its report-card note", (await prisma.termReportNote.count({ where: { schoolId } })) === 0);
  ok("its lesson", (await prisma.timetableEntry.count({ where: { schoolId } })) === 0);
  ok(
    "its teaching post, and only its",
    (await prisma.staffAssignment.count({ where: { schoolId } })) === 1 &&
      (await prisma.staffAssignment.count({ where: { classId: s2b.id } })) === 1,
  );
  ok("its whole-class discipline entry", (await prisma.disciplineClassDeduction.count({ where: { id: deduction.id } })) === 0);

  const keptRecord = await prisma.disciplineRecord.findUnique({ where: { id: record.id } });
  ok(
    "the student's discipline record and points are kept, unlinked",
    keptRecord !== null &&
      keptRecord.pointsDeducted === 2 &&
      keptRecord.classDeductionId === null &&
      keptRecord.classDeductionSchoolId === null,
  );
  ok(
    "the students are kept, and the one who moved stays in S2 B",
    (await prisma.student.count({ where: { id: { in: [stays.id, moved.id, late.id] } } })) === 3 &&
      (await prisma.studentClassEnrollment.count({ where: { studentId: moved.id, classId: s2b.id, isActive: true } })) === 1,
  );
  ok(
    "the subject, the teacher and the other classes are kept",
    (await prisma.subject.count({ where: { id: subject.id } })) === 1 &&
      (await prisma.staffMember.count({ where: { id: teacher.id } })) === 1 &&
      (await prisma.physicalClass.count({ where: { id: { in: [s2b.id, pastClass.id, nextClass.id] } } })) === 3,
  );
  ok("another school's class is untouched", (await prisma.physicalClass.count({ where: { id: othersClass.id } })) === 1);
  ok("the user who recorded things is kept", (await prisma.user.count({ where: { id: user.id } })) === 1);

  // -------------------------------------------------------------------------
  console.log("\nAn empty class");

  const emptyAsk = await deleteClass(prisma, { schoolId, classId: nextClass.id });
  const emptyImpact = !emptyAsk.ok && emptyAsk.reason === "confirm" ? emptyAsk.impact : null;
  ok(
    "is asked first too, with every count zero",
    emptyImpact !== null && Object.values(emptyImpact).every((count) => count === 0),
  );
  const emptyDone = await deleteClass(prisma, {
    schoolId,
    classId: nextClass.id,
    confirmName: "S3 A",
    confirmedImpact: emptyImpact ? classImpactKey(emptyImpact) : "",
  });
  ok("and deleted once confirmed", emptyDone.ok && (await prisma.physicalClass.count({ where: { id: nextClass.id } })) === 0);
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
