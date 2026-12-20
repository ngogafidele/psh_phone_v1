/**
 * Discipline checks — the Definition of Done items that are about arithmetic
 * and history rather than pixels.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-discipline.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import {
  DISCIPLINE_STARTING_POINTS,
  averageOfPoints,
  byPointsAscending,
  CLASS_DEDUCTION_VIOLATION_NAME,
  pointsFromDeductions,
  summariseClassDeduction,
} from "../lib/discipline.ts";
import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import {
  Gender,
  StudentStatus,
  ViolationCategory,
} from "../lib/generated/prisma/enums.ts";
import {
  editRecordSchema,
  recordViolationSchema,
  violationSchema,
} from "../lib/schemas/discipline.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(
    `  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`,
  );
  if (condition) pass += 1;
  else fail += 1;
}

const kigali = await prisma.school.findUniqueOrThrow({
  where: { slug: "kigali-heights-academy" },
});
const year = await prisma.academicYear.findFirstOrThrow({
  where: { schoolId: kigali.id, isCurrent: true },
});
const terms = await prisma.term.findMany({
  where: { schoolId: kigali.id, academicYearId: year.id },
  orderBy: { sequence: "asc" },
});
const termOne = terms[0]!;
const termTwo = terms[1]!;
const recorder = await prisma.user.findUniqueOrThrow({
  where: { email: "admin@kigaliheights.demo" },
});

const MARK = "ZZ-DISC";

async function removeVerificationData() {
  const students = await prisma.student.findMany({
    where: { schoolId: kigali.id, studentNumber: { startsWith: MARK } },
    select: { id: true },
  });

  for (const student of students) {
    await prisma.disciplineRecord.deleteMany({ where: { studentId: student.id } });
    await prisma.studentClassEnrollment.deleteMany({
      where: { studentId: student.id },
    });
    await prisma.student.delete({ where: { id: student.id } });
  }

  await prisma.disciplineRecord.deleteMany({
    where: { violation: { name: { startsWith: MARK } } },
  });
  await prisma.violation.deleteMany({
    where: { schoolId: kigali.id, name: { startsWith: MARK } },
  });
  await prisma.physicalClass.deleteMany({
    where: { schoolId: kigali.id, name: { startsWith: "ZZ Disc" } },
  });
}

await removeVerificationData();

// ---------------------------------------------------------------------------
// Pure arithmetic — no database required
// ---------------------------------------------------------------------------

console.log("\nThe 40-point rule");

ok(
  "a student with no deductions is on a full 40",
  pointsFromDeductions(0).current === DISCIPLINE_STARTING_POINTS,
);
ok(
  "deductions subtract from 40",
  pointsFromDeductions(12).current === 28 &&
    pointsFromDeductions(12).deducted === 12,
);
ok(
  "a score never goes negative",
  pointsFromDeductions(55).current === 0,
);
ok(
  "the starting figure is always reported alongside",
  pointsFromDeductions(7).startingPoints === DISCIPLINE_STARTING_POINTS,
);
ok("an empty class has no average", averageOfPoints([]) === null);
ok(
  "averages are the mean of current scores, to one decimal",
  averageOfPoints([40, 35, 30]) === 35 && averageOfPoints([40, 39]) === 39.5,
);
ok(
  "sorting puts the lowest score first",
  [
    { points: pointsFromDeductions(0), name: "A" },
    { points: pointsFromDeductions(20), name: "B" },
    { points: pointsFromDeductions(5), name: "C" },
  ]
    .sort(byPointsAscending)
    .map((entry) => entry.points.current)
    .join(",") === "20,35,40",
);

// ---------------------------------------------------------------------------
// Against the database
// ---------------------------------------------------------------------------

const cls = await prisma.physicalClass.create({
  data: {
    schoolId: kigali.id,
    academicYearId: year.id,
    name: "ZZ Disc A",
    level: "Senior 4",
    capacity: 10,
  },
});

async function makeStudent(suffix: string, lastName: string) {
  const student = await prisma.student.create({
    data: {
      schoolId: kigali.id,
      studentNumber: `${MARK}-${suffix}`,
      name: `${lastName} Test`,
      gender: Gender.FEMALE,
      dateOfBirth: new Date("2010-01-01T00:00:00.000Z"),
      admissionDate: new Date("2026-01-12T00:00:00.000Z"),
      status: StudentStatus.ACTIVE,
    },
  });

  await prisma.studentClassEnrollment.create({
    data: {
      schoolId: kigali.id,
      studentId: student.id,
      classId: cls.id,
      academicYearId: year.id,
      isActive: true,
    },
  });

  return student;
}

const clean = await makeStudent("001", "Clean");
const busy = await makeStudent("002", "Busy");

const violation = await prisma.violation.create({
  data: {
    schoolId: kigali.id,
    name: `${MARK} Late`,
    category: ViolationCategory.ATTENDANCE,
    defaultDeduction: 2,
    isActive: true,
  },
});

console.log("\nDerived scores");

const record = async (
  studentId: string,
  termId: string,
  points: number,
  when: Date,
) =>
  prisma.disciplineRecord.create({
    data: {
      schoolId: kigali.id,
      studentId,
      violationId: violation.id,
      termId,
      recordedById: recorder.id,
      pointsDeducted: points,
      occurredAt: when,
    },
  });

// Dated inside the term they belong to. Hardcoded dates drifted out of their
// terms when the calendar moved to a September start, which the assertions
// below would not have caught — they only sum points.
const dayWithin = (term: { startDate: Date }, offset: number) =>
  new Date(term.startDate.getTime() + offset * 86_400_000);

await record(busy.id, termOne.id, 2, dayWithin(termOne, 7));
await record(busy.id, termOne.id, 5, dayWithin(termOne, 21));
await record(busy.id, termTwo.id, 10, dayWithin(termTwo, 14));

const sumFor = async (studentId: string, termId: string) =>
  (
    await prisma.disciplineRecord.aggregate({
      where: { schoolId: kigali.id, studentId, termId },
      _sum: { pointsDeducted: true },
    })
  )._sum.pointsDeducted ?? 0;

const termOnePoints = pointsFromDeductions(await sumFor(busy.id, termOne.id));
const termTwoPoints = pointsFromDeductions(await sumFor(busy.id, termTwo.id));
const cleanPoints = pointsFromDeductions(await sumFor(clean.id, termOne.id));

ok(
  "deductions accumulate within a term",
  termOnePoints.current === 33 && termOnePoints.deducted === 7,
  `Term 1: ${termOnePoints.current}/40`,
);
ok(
  "each term is scored independently",
  termTwoPoints.current === 30 && termTwoPoints.deducted === 10,
  `Term 2: ${termTwoPoints.current}/40`,
);
ok(
  "a student with no records still has a full 40",
  cleanPoints.current === DISCIPLINE_STARTING_POINTS,
);

// A recorder may lower a deduction to 0 (2026-10-23): the record is logged
// and costs nothing. The database refuses only a negative deduction.
await record(clean.id, termOne.id, 0, dayWithin(termOne, 10));
ok(
  "a 0-point record is accepted and leaves the score at 40",
  pointsFromDeductions(await sumFor(clean.id, termOne.id)).current ===
    DISCIPLINE_STARTING_POINTS,
);
ok(
  "a negative deduction is rejected by the database",
  await record(clean.id, termOne.id, -1, dayWithin(termOne, 11)).then(
    () => false,
    () => true,
  ),
);

console.log("\nClass roster");

const enrolled = await prisma.studentClassEnrollment.findMany({
  where: { schoolId: kigali.id, classId: cls.id, isActive: true },
  select: { student: { select: { id: true, name: true } } },
});

const grouped = await prisma.disciplineRecord.groupBy({
  by: ["studentId"],
  where: { schoolId: kigali.id, termId: termOne.id },
  _sum: { pointsDeducted: true },
});
const byStudent = new Map(
  grouped.map((row) => [row.studentId, row._sum.pointsDeducted ?? 0]),
);

const roster = enrolled
  .map((entry) => ({
    ...entry.student,
    points: pointsFromDeductions(byStudent.get(entry.student.id) ?? 0),
  }))
  .sort(byPointsAscending);

ok(
  "students with a clean record are not dropped from the roster",
  roster.length === 2,
  `${roster.length} students`,
);
ok(
  "the roster is sorted lowest points first",
  roster[0]!.points.current === 33 && roster[1]!.points.current === 40,
);
ok(
  "the class average is the mean of current scores",
  averageOfPoints(roster.map((entry) => entry.points.current)) === 36.5,
);

console.log("\nHistorical accuracy");

await prisma.violation.update({
  where: { id: violation.id },
  data: { defaultDeduction: 25 },
});

const untouched = await prisma.disciplineRecord.findMany({
  where: { studentId: busy.id, termId: termOne.id },
  select: { pointsDeducted: true },
});

ok(
  "changing a violation does not rewrite records already made",
  untouched.every((row) => row.pointsDeducted !== 25) &&
    untouched.reduce((sum, row) => sum + row.pointsDeducted, 0) === 7,
  "still 2 + 5",
);
ok(
  "the score after the change is unchanged",
  pointsFromDeductions(await sumFor(busy.id, termOne.id)).current === 33,
);
ok(
  "the recording user is preserved on every record",
  (
    await prisma.disciplineRecord.findMany({
      where: { studentId: busy.id },
      select: { recordedById: true },
    })
  ).every((row) => row.recordedById === recorder.id),
);

console.log("\nStarting a new term (Definition of Done item 9)");

const before = await prisma.disciplineRecord.count({
  where: { schoolId: kigali.id, studentId: busy.id },
});

const previouslyCurrent = terms.find((entry) => entry.isCurrent) ?? terms[2]!;

await prisma.$transaction([
  prisma.term.updateMany({
    where: { schoolId: kigali.id, academicYearId: year.id },
    data: { isCurrent: false },
  }),
  prisma.term.update({
    where: { id: termOne.id },
    data: { isCurrent: true },
  }),
]);

const after = await prisma.disciplineRecord.count({
  where: { schoolId: kigali.id, studentId: busy.id },
});

ok("switching the current term destroys no records", before === after, `${after} records`);
ok(
  "the previous term's score is still derivable",
  pointsFromDeductions(await sumFor(busy.id, termTwo.id)).current === 30,
);

// Put the calendar back as it was.
await prisma.$transaction([
  prisma.term.updateMany({
    where: { schoolId: kigali.id, academicYearId: year.id },
    data: { isCurrent: false },
  }),
  prisma.term.update({
    where: { id: previouslyCurrent.id },
    data: { isCurrent: true },
  }),
]);

ok(
  "the original current term is restored",
  (
    await prisma.term.findFirstOrThrow({
      where: { schoolId: kigali.id, isCurrent: true },
      select: { id: true },
    })
  ).id === previouslyCurrent.id,
);

console.log("\nForm rules");

// The deduction is submitted now, since a recorder may lower it; the cap at
// the violation's configured deduction is the action's. Term and recorder
// are still never accepted from the client.
const recordForm = { studentId: "s1", violationId: "v1", occurredAt: "2026-09-14" };
ok(
  "the deduction is taken from the form; term and recorder are not",
  (() => {
    const result = recordViolationSchema.safeParse({
      ...recordForm,
      pointsDeducted: "1",
      termId: "t-other",
      recordedById: "someone-else",
    });

    return (
      result.success &&
      result.data.pointsDeducted === 1 &&
      !("termId" in result.data) &&
      !("recordedById" in result.data)
    );
  })(),
);
ok(
  "a deduction of 0 is accepted from the form",
  recordViolationSchema.safeParse({ ...recordForm, pointsDeducted: "0" }).success,
);
ok(
  "a blank, negative or fractional deduction is refused",
  ["", "-1", "2.5"].every(
    (pointsDeducted) =>
      !recordViolationSchema.safeParse({ ...recordForm, pointsDeducted }).success,
  ),
);
ok(
  "a violation must deduct at least one point",
  !violationSchema.safeParse({
    name: "Nothing",
    category: ViolationCategory.OTHER,
    defaultDeduction: "0",
  }).success,
);
ok(
  "a single violation cannot exceed the full 40",
  !violationSchema.safeParse({
    name: "Everything",
    category: ViolationCategory.OTHER,
    defaultDeduction: "41",
  }).success,
);
ok(
  "a valid violation is accepted",
  violationSchema.safeParse({
    name: "Late to School",
    category: ViolationCategory.ATTENDANCE,
    defaultDeduction: "2",
    isActive: "on",
  }).success,
);

console.log("\nEditing a record (2026-10-27)");

async function refused(work: () => Promise<unknown>) {
  try {
    await work();
    return false;
  } catch {
    return true;
  }
}

ok(
  "the edit form names the record, never the student",
  (() => {
    const result = editRecordSchema.safeParse({
      recordId: "r1",
      studentId: "someone-else",
      violationId: "v1",
      occurredAt: "2026-09-14",
      pointsDeducted: "1",
    });
    return result.success && result.data.recordId === "r1" && !("studentId" in result.data);
  })(),
);
ok(
  "the edit form needs the record",
  !editRecordSchema.safeParse({ violationId: "v1", occurredAt: "2026-09-14", pointsDeducted: "1" })
    .success,
);

const shout = await prisma.violation.create({
  data: {
    schoolId: kigali.id,
    name: `${MARK} Shout`,
    category: ViolationCategory.BEHAVIOR,
    defaultDeduction: 3,
  },
});
const noise = await prisma.violation.create({
  data: {
    schoolId: kigali.id,
    name: `${MARK} Noise`,
    category: ViolationCategory.BEHAVIOR,
    defaultDeduction: 5,
  },
});
const edited = await makeStudent("003", "Edited");
const original = await prisma.disciplineRecord.create({
  data: {
    schoolId: kigali.id,
    studentId: edited.id,
    violationId: shout.id,
    termId: termOne.id,
    recordedById: recorder.id,
    pointsDeducted: 3,
    occurredAt: termOne.startDate,
  },
});

// As editDisciplineRecordAction writes it: applied only if the record still
// says what the editor saw, with the edit kept in the same transaction.
const seenFirst = {
  violationId: original.violationId,
  occurredAt: original.occurredAt,
  pointsDeducted: original.pointsDeducted,
  notes: original.notes,
};
const changedTo = { violationId: noise.id, occurredAt: original.occurredAt, pointsDeducted: 4, notes: "Corrected" };

async function applyEdit(seen: typeof seenFirst, to: typeof seenFirst) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.disciplineRecord.updateMany({
      where: { id: original.id, schoolId: kigali.id, ...seen },
      data: to,
    });
    if (count === 0) return false;
    await tx.disciplineRecordEdit.create({
      data: {
        schoolId: kigali.id,
        disciplineRecordId: original.id,
        editedById: recorder.id,
        violationIdBefore: seen.violationId,
        violationIdAfter: to.violationId,
        occurredAtBefore: seen.occurredAt,
        occurredAtAfter: to.occurredAt,
        pointsBefore: seen.pointsDeducted,
        pointsAfter: to.pointsDeducted,
        notesBefore: seen.notes,
        notesAfter: to.notes,
      },
    });
    return true;
  });
}

ok("an edit applies to a record that still says what was seen", await applyEdit(seenFirst, changedTo));

const afterEdit = await prisma.disciplineRecord.findUniqueOrThrow({
  where: { id: original.id },
  include: { edits: true },
});
ok(
  "the record now says what the edit chose, recorder unchanged",
  afterEdit.violationId === noise.id &&
    afterEdit.pointsDeducted === 4 &&
    afterEdit.notes === "Corrected" &&
    afterEdit.recordedById === recorder.id,
);
ok(
  "the edit keeps both sides",
  afterEdit.edits.length === 1 &&
    afterEdit.edits[0]!.violationIdBefore === shout.id &&
    afterEdit.edits[0]!.pointsBefore === 3 &&
    afterEdit.edits[0]!.pointsAfter === 4 &&
    afterEdit.edits[0]!.notesBefore === null,
);
ok(
  "points follow the edited record",
  pointsFromDeductions(
    (
      await prisma.disciplineRecord.aggregate({
        where: { studentId: edited.id, termId: termOne.id },
        _sum: { pointsDeducted: true },
      })
    )._sum.pointsDeducted ?? 0,
  ).current === 36,
);
ok(
  "a second editor who saw the old record changes nothing",
  !(await applyEdit(seenFirst, { ...seenFirst, pointsDeducted: 1 })) &&
    (await prisma.disciplineRecord.findUniqueOrThrow({ where: { id: original.id } })).pointsDeducted === 4 &&
    (await prisma.disciplineRecordEdit.count({ where: { disciplineRecordId: original.id } })) === 1,
);

const editRow = {
  schoolId: kigali.id,
  disciplineRecordId: original.id,
  editedById: recorder.id,
  violationIdBefore: noise.id,
  violationIdAfter: noise.id,
  occurredAtBefore: original.occurredAt,
  occurredAtAfter: original.occurredAt,
  pointsBefore: 4,
  pointsAfter: 4,
  notesBefore: "Corrected",
  notesAfter: "Corrected",
};
ok(
  "an edit that changes nothing is refused (DisciplineRecordEdit_changed_check)",
  await refused(() => prisma.disciplineRecordEdit.create({ data: editRow })),
);
ok(
  "notes going from blank to written count as a change",
  !(await refused(() =>
    prisma.disciplineRecordEdit.create({ data: { ...editRow, notesBefore: null } }),
  )),
);
ok(
  "a negative deduction is refused (DisciplineRecordEdit_points_check)",
  await refused(() =>
    prisma.disciplineRecordEdit.create({ data: { ...editRow, pointsAfter: -1 } }),
  ),
);

const elsewhere = await prisma.violation.findFirstOrThrow({
  where: { school: { slug: "rwamagana-girls-school" } },
  select: { id: true },
});
ok(
  "an edit cannot name another school's violation",
  await refused(() =>
    prisma.disciplineRecordEdit.create({ data: { ...editRow, violationIdAfter: elsewhere.id } }),
  ),
);
ok(
  "a violation an edit names cannot be deleted",
  await refused(() => prisma.violation.delete({ where: { id: shout.id } })),
);

await prisma.disciplineRecord.delete({ where: { id: original.id } });
ok(
  "removing a record removes its edits",
  (await prisma.disciplineRecordEdit.count({ where: { disciplineRecordId: original.id } })) === 0,
);

console.log("\nA violation for a whole class (2026-11-12)");

const classDay = dayWithin(termOne, 30);
const classStudents = [clean, busy, edited];
const counted = { deletedAt: null, student: { deletedAt: null } } as const;
const classRecord = (studentId: string) => ({
  schoolId: kigali.id,
  studentId,
  violationId: violation.id,
  termId: termOne.id,
  recordedById: recorder.id,
  pointsDeducted: 2,
  occurredAt: classDay,
  notes: "Whole class",
});
// What counts towards a score: `sumFor` above adds deleted records too.
const countedFor = async (studentId: string) =>
  (
    await prisma.disciplineRecord.aggregate({
      where: { schoolId: kigali.id, studentId, termId: termOne.id, ...counted },
      _sum: { pointsDeducted: true },
    })
  )._sum.pointsDeducted ?? 0;
const busyBefore = await countedFor(busy.id);

// The write recordClassViolationAction makes: the class's row and every
// student's record in one statement.
const deduction = await prisma.disciplineClassDeduction.create({
  data: {
    schoolId: kigali.id,
    classId: cls.id,
    recordedById: recorder.id,
    records: { createMany: { data: classStudents.map((student) => classRecord(student.id)) } },
  },
  include: { records: true },
});
ok(
  "one write gives every student a record, linked to the class's row",
  deduction.records.length === 3 &&
    deduction.records.every(
      (entry) =>
        entry.classDeductionId === deduction.id &&
        entry.classDeductionSchoolId === kigali.id &&
        entry.recordedById === recorder.id,
    ),
);
ok(
  "each student's points drop by it, derived as ever",
  (await countedFor(busy.id)) === busyBefore + 2,
);

ok(
  "a student who cannot be recorded stops the whole write",
  (await refused(() =>
    prisma.disciplineClassDeduction.create({
      data: {
        schoolId: kigali.id,
        classId: cls.id,
        recordedById: recorder.id,
        records: {
          createMany: { data: [classRecord(clean.id), classRecord("zz-no-such-student")] },
        },
      },
    }),
  )) &&
    (await prisma.disciplineClassDeduction.count({ where: { classId: cls.id } })) === 1 &&
    (await prisma.disciplineRecord.count({
      where: { studentId: clean.id, occurredAt: classDay },
    })) === 1,
);

const otherSchoolClass = await prisma.physicalClass.findFirstOrThrow({
  where: { school: { slug: "rwamagana-girls-school" } },
  select: { id: true, schoolId: true },
});
ok(
  "it cannot name another school's class",
  await refused(() =>
    prisma.disciplineClassDeduction.create({
      data: { schoolId: kigali.id, classId: otherSchoolClass.id, recordedById: recorder.id },
    }),
  ),
);
ok(
  "a record's link needs its own copy of the school (DisciplineRecord_classDeduction_school_check)",
  await refused(() =>
    prisma.disciplineRecord.update({
      where: { id: deduction.records[0]!.id },
      data: { classDeductionSchoolId: null },
    }),
  ),
);
ok(
  "and the copy must be the record's school",
  await refused(() =>
    prisma.disciplineRecord.update({
      where: { id: deduction.records[0]!.id },
      data: { classDeductionSchoolId: otherSchoolClass.schoolId },
    }),
  ),
);

// The "already recorded for this class on that date" question.
const alreadyRecorded = (on: Date) =>
  prisma.disciplineRecord.count({
    where: {
      schoolId: kigali.id,
      violationId: violation.id,
      occurredAt: on,
      classDeduction: { classId: cls.id },
      ...counted,
    },
  });
ok(
  "the same violation on the same date is seen as already recorded for the class",
  (await alreadyRecorded(classDay)) === 3 && (await alreadyRecorded(dayWithin(termOne, 31))) === 0,
);

const standing = (deductionId: string) =>
  prisma.disciplineRecord.findMany({
    where: { classDeductionId: deductionId, termId: termOne.id, ...counted },
    select: { pointsDeducted: true, occurredAt: true, notes: true, violation: { select: { name: true } } },
  });
const summaryOf = async (deductionId: string) =>
  summariseClassDeduction(
    (await standing(deductionId)).map((entry) => ({
      violationName: entry.violation.name,
      occurredAt: entry.occurredAt,
      pointsDeducted: entry.pointsDeducted,
      notes: entry.notes,
    })),
  );
const whole = await summaryOf(deduction.id);
ok(
  "its summary is read from its records",
  whole.students === 3 && whole.points === 2 && whole.violationName === violation.name,
);

await prisma.disciplineRecord.update({
  where: { id: deduction.records[1]!.id },
  data: { pointsDeducted: 1 },
});
ok(
  "after one record is edited, the points are no longer given as one figure",
  (await summaryOf(deduction.id)).points === null,
);

// One student's record deleted on its own first, by its own deleter.
const earlier = new Date(Date.now() - 60_000);
await prisma.disciplineRecord.update({
  where: { id: deduction.records[2]!.id },
  data: { deletedAt: earlier, deletedById: recorder.id },
});

// The write undoClassDeductionAction makes.
const undo = () =>
  prisma.disciplineRecord.updateMany({
    where: { classDeductionId: deduction.id, schoolId: kigali.id, deletedAt: null },
    data: { deletedAt: new Date(), deletedById: recorder.id },
  });
ok("undoing deletes the records that still stand", (await undo()).count === 2);
ok(
  "a record deleted earlier is left as it was",
  (
    await prisma.disciplineRecord.findUniqueOrThrow({ where: { id: deduction.records[2]!.id } })
  ).deletedAt?.getTime() === earlier.getTime(),
);
ok(
  "the points come back at once",
  (await countedFor(busy.id)) === busyBefore,
);
ok("undoing twice changes nothing", (await undo()).count === 0);
ok(
  "an undone one is no longer listed for the class",
  (await prisma.disciplineClassDeduction.count({
    where: { classId: cls.id, records: { some: { termId: termOne.id, ...counted } } },
  })) === 0,
);
ok(
  "but its row is kept as the trace",
  (await prisma.disciplineClassDeduction.count({ where: { id: deduction.id } })) === 1,
);

// Points taken for a written reason ("Deliberation") instead of a violation:
// the upsert classDeductionViolation makes, then the same write.
const hadReasonViolation =
  (await prisma.violation.count({
    where: { schoolId: kigali.id, name: CLASS_DEDUCTION_VIOLATION_NAME },
  })) > 0;
const reasonViolation = () =>
  prisma.violation.upsert({
    where: { schoolId_name: { schoolId: kigali.id, name: CLASS_DEDUCTION_VIOLATION_NAME } },
    update: {},
    create: {
      schoolId: kigali.id,
      name: CLASS_DEDUCTION_VIOLATION_NAME,
      category: ViolationCategory.OTHER,
      defaultDeduction: DISCIPLINE_STARTING_POINTS,
      isActive: false,
    },
  });
const reasonHome = await reasonViolation();
ok(
  "a written reason has one violation to go under, made once",
  (await reasonViolation()).id === reasonHome.id &&
    (await prisma.violation.count({
      where: { schoolId: kigali.id, name: CLASS_DEDUCTION_VIOLATION_NAME },
    })) === 1,
);
if (!hadReasonViolation) {
  ok(
    "it is made retired and worth the full 40, so it is never offered as a violation",
    !reasonHome.isActive &&
      reasonHome.defaultDeduction === DISCIPLINE_STARTING_POINTS &&
      (await prisma.violation.count({
        where: { schoolId: kigali.id, isActive: true, name: CLASS_DEDUCTION_VIOLATION_NAME },
      })) === 0,
  );
}

const reasonDay = dayWithin(termOne, 40);
const forReason = await prisma.disciplineClassDeduction.create({
  data: {
    schoolId: kigali.id,
    classId: cls.id,
    recordedById: recorder.id,
    records: {
      createMany: {
        data: [clean, busy].map((student) => ({
          ...classRecord(student.id),
          violationId: reasonHome.id,
          pointsDeducted: 5,
          occurredAt: reasonDay,
          notes: "ZZ-DISC Deliberation",
        })),
      },
    },
  },
});
const reasonSummary = await summaryOf(forReason.id);
ok(
  "points taken for a reason carry it on every record",
  reasonSummary.students === 2 &&
    reasonSummary.points === 5 &&
    reasonSummary.notes === "ZZ-DISC Deliberation" &&
    reasonSummary.violationName === CLASS_DEDUCTION_VIOLATION_NAME,
);
const sameReason = (notes: string) =>
  prisma.disciplineRecord.count({
    where: {
      schoolId: kigali.id,
      violationId: reasonHome.id,
      occurredAt: reasonDay,
      classDeduction: { classId: cls.id },
      notes,
      ...counted,
    },
  });
ok(
  "the same reason on the same date is asked about; another reason is not",
  (await sameReason("ZZ-DISC Deliberation")) === 2 && (await sameReason("ZZ-DISC Trip")) === 0,
);

// Editing it for the whole class: the transaction editClassDeductionAction
// runs. One student's record already says what the edit will.
const classEdit = {
  violationId: reasonHome.id,
  occurredAt: reasonDay,
  pointsDeducted: 3,
  notes: "ZZ-DISC Deliberation, revised",
};
const cleanRecord = await prisma.disciplineRecord.findFirstOrThrow({
  where: { classDeductionId: forReason.id, studentId: clean.id },
});
await prisma.disciplineRecord.update({ where: { id: cleanRecord.id }, data: classEdit });

const editForClass = (after: typeof classEdit) =>
  prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT id FROM "DisciplineRecord"
      WHERE "classDeductionId" = ${forReason.id}
        AND "schoolId" = ${kigali.id}
        AND "deletedAt" IS NULL
      FOR UPDATE`;

    const records = await tx.disciplineRecord.findMany({
      where: { classDeductionId: forReason.id, schoolId: kigali.id, termId: termOne.id, ...counted },
    });
    const differing = records.filter(
      (entry) =>
        entry.violationId !== after.violationId ||
        entry.occurredAt.getTime() !== after.occurredAt.getTime() ||
        entry.pointsDeducted !== after.pointsDeducted ||
        entry.notes !== after.notes,
    );

    if (differing.length === 0) return 0;

    await tx.disciplineRecord.updateMany({
      where: { id: { in: differing.map((entry) => entry.id) }, schoolId: kigali.id },
      data: after,
    });
    await tx.disciplineRecordEdit.createMany({
      data: differing.map((entry) => ({
        schoolId: kigali.id,
        disciplineRecordId: entry.id,
        editedById: recorder.id,
        violationIdBefore: entry.violationId,
        violationIdAfter: after.violationId,
        occurredAtBefore: entry.occurredAt,
        occurredAtAfter: after.occurredAt,
        pointsBefore: entry.pointsDeducted,
        pointsAfter: after.pointsDeducted,
        notesBefore: entry.notes,
        notesAfter: after.notes,
      })),
    });

    return differing.length;
  });

ok("an edit for the class changes only the records that differ", (await editForClass(classEdit)) === 1);
const editedSummary = await summaryOf(forReason.id);
ok(
  "every record then says the same again",
  editedSummary.students === 2 &&
    editedSummary.points === 3 &&
    editedSummary.notes === "ZZ-DISC Deliberation, revised",
);
const classEdits = await prisma.disciplineRecordEdit.findMany({
  where: { disciplineRecord: { classDeductionId: forReason.id } },
});
ok(
  "each changed record keeps its own before and after, and who edited it",
  classEdits.length === 1 &&
    classEdits[0]!.disciplineRecordId !== cleanRecord.id &&
    classEdits[0]!.pointsBefore === 5 &&
    classEdits[0]!.pointsAfter === 3 &&
    classEdits[0]!.notesBefore === "ZZ-DISC Deliberation" &&
    classEdits[0]!.editedById === recorder.id,
);
ok("saving the same again changes nothing", (await editForClass(classEdit)) === 0);
ok(
  "its points follow the edit",
  (await countedFor(busy.id)) === busyBefore + 3,
);

await prisma.disciplineRecord.deleteMany({ where: { classDeductionId: forReason.id } });
if (!hadReasonViolation) {
  // Only if this run made it: a school's own is left alone.
  await prisma.violation.delete({ where: { id: reasonHome.id } });
}

// Deleting a class happens only by reclassifying; its records then stand alone.
const doomed = await prisma.physicalClass.create({
  data: {
    schoolId: kigali.id,
    academicYearId: year.id,
    name: "ZZ Disc B",
    level: "Senior 4",
    capacity: 10,
  },
});
const orphaned = await prisma.disciplineClassDeduction.create({
  data: {
    schoolId: kigali.id,
    classId: doomed.id,
    recordedById: recorder.id,
    records: { createMany: { data: [classRecord(clean.id)] } },
  },
  include: { records: true },
});
await prisma.physicalClass.delete({ where: { id: doomed.id } });
const survivor = await prisma.disciplineRecord.findUnique({
  where: { id: orphaned.records[0]!.id },
});
ok(
  "deleting a class keeps its students' records, as ordinary ones",
  survivor !== null &&
    survivor.classDeductionId === null &&
    survivor.classDeductionSchoolId === null &&
    (await prisma.disciplineClassDeduction.count({ where: { id: orphaned.id } })) === 0,
);

console.log("\nCleaning up");
await removeVerificationData();

ok(
  "verification data removed",
  (await prisma.student.count({
    where: { studentNumber: { startsWith: MARK } },
  })) === 0 &&
    (await prisma.violation.count({
      where: { name: { startsWith: MARK } },
    })) === 0,
);

console.log(`\n${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
