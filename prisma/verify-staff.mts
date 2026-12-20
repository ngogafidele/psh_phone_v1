/**
 * Data-layer checks for the Staff schema.
 *
 * Exercises the guarantees the Staff Server Actions will rely on: cross-school
 * composite foreign keys, the subject mirror-column CHECKs, the NULLS NOT
 * DISTINCT assignment index, the one-active-class-teacher rule, and the
 * attendance and leave constraints.
 *
 * Everything it creates, it removes again — on entry as well as exit, so an
 * interrupted run does not poison the next one.
 *
 *   node prisma/verify-staff.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import {
  EmploymentType,
  Gender,
  LeaveStatus,
  LeaveType,
  StaffAssignmentRole,
  StaffAttendanceStatus,
  StaffPosition,
  StaffStatus,
} from "../lib/generated/prisma/enums.ts";
import {
  createAssignmentSchema,
  createLeaveRequestSchema,
  decideLeaveRequestSchema,
  recordAttendanceSchema,
} from "../lib/schemas/staff.ts";
import { academicYearStartYearFor } from "../lib/academic-year.ts";
import { workingDaysBetween } from "../lib/staff.ts";
import {
  formatStaffNumber,
  highestIssuedStaffSequence,
} from "../lib/staff-numbers.ts";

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

async function mustReject(name: string, fn: () => Promise<unknown>) {
  try {
    await fn();
    ok(name, false, "the write was ACCEPTED but should have been rejected");
  } catch (error) {
    const message =
      error instanceof Error ? error.message.split("\n")[0] : String(error);
    ok(name, true, message.slice(0, 66));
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
const term = await prisma.term.findFirstOrThrow({
  where: { schoolId: kigali.id, isCurrent: true },
});
const kigaliSubject = await prisma.subject.findFirstOrThrow({
  where: { schoolId: kigali.id },
});
const rwamaganaClass = await prisma.physicalClass.findFirstOrThrow({
  where: { schoolId: rwamagana.id },
});
const rwamaganaSubject = await prisma.subject.findFirstOrThrow({
  where: { schoolId: rwamagana.id },
});
const rwamaganaStaff = await prisma.staffMember.findFirstOrThrow({
  where: { schoolId: rwamagana.id },
});
const recorder = await prisma.user.findUniqueOrThrow({
  where: { email: "admin@kigaliheights.demo" },
});

const MARK = "ZZ-STAFF-VERIFY";
const LOGIN_MARK = "zz-staff-verify";

async function removeVerificationData() {
  const members = await prisma.staffMember.findMany({
    where: { schoolId: kigali.id, staffNumber: { startsWith: MARK } },
    select: { id: true },
  });

  for (const member of members) {
    await prisma.staffAttendanceRecord.deleteMany({
      where: { staffMemberId: member.id },
    });
    await prisma.staffLeaveRequest.deleteMany({
      where: { staffMemberId: member.id },
    });
    await prisma.staffAssignment.deleteMany({
      where: { staffMemberId: member.id },
    });
    await prisma.staffMember.delete({ where: { id: member.id } });
  }

  // Fixture classes, removed after the assignments that referenced them.
  await prisma.physicalClass.deleteMany({
    where: { schoolId: kigali.id, name: { startsWith: "ZZ Staff Verify" } },
  });

  // Fixture logins; their memberships go with them (cascade).
  await prisma.user.deleteMany({ where: { email: { startsWith: LOGIN_MARK } } });
}

await removeVerificationData();

// The script owns its own classes. Seeded classes already have a class teacher,
// so borrowing one would make the uniqueness checks depend on seed data.
const kigaliClass = await prisma.physicalClass.create({
  data: {
    schoolId: kigali.id,
    academicYearId: year.id,
    name: "ZZ Staff Verify A",
    level: "Senior 4",
    capacity: 30,
  },
});
const otherKigaliClass = await prisma.physicalClass.create({
  data: {
    schoolId: kigali.id,
    academicYearId: year.id,
    name: "ZZ Staff Verify B",
    level: "Senior 4",
    capacity: 30,
  },
});

console.log("\nCross-school scoping");

ok(
  "another school's staff member is not found when scoped to this school",
  (await prisma.staffMember.findFirst({
    where: { id: rwamaganaStaff.id, schoolId: kigali.id },
  })) === null,
);

ok(
  "another school's subject is not found when scoped to this school",
  (await prisma.subject.findFirst({
    where: { id: rwamaganaSubject.id, schoolId: kigali.id },
  })) === null,
);

const member = await prisma.staffMember.create({
  data: {
    schoolId: kigali.id,
    staffNumber: `${MARK}-001`,
    name: "Teacher Verify",
    gender: Gender.FEMALE,
    position: StaffPosition.TEACHER,
    employmentType: EmploymentType.FULL_TIME,
    status: StaffStatus.ACTIVE,
    hireDate: new Date("2024-01-15T00:00:00.000Z"),
  },
});

ok("staff member created", Boolean(member.id), member.staffNumber);

await mustReject("a duplicate staff number in the same school is rejected", () =>
  prisma.staffMember.create({
    data: {
      schoolId: kigali.id,
      staffNumber: `${MARK}-001`,
      name: "Teacher Clash",
      gender: Gender.MALE,
      position: StaffPosition.TEACHER,
      employmentType: EmploymentType.FULL_TIME,
      hireDate: new Date("2024-01-15T00:00:00.000Z"),
    },
  }),
);

console.log("\nAssignments — composite foreign keys");

await mustReject(
  "cannot assign a staff member to another school's class",
  () =>
    prisma.staffAssignment.create({
      data: {
        schoolId: kigali.id,
        staffMemberId: member.id,
        classId: rwamaganaClass.id,
        academicYearId: year.id,
        role: StaffAssignmentRole.SUBJECT_TEACHER,
      },
    }),
);

await mustReject("cannot reference another school's subject", () =>
  prisma.staffAssignment.create({
    data: {
      schoolId: kigali.id,
      staffMemberId: member.id,
      classId: kigaliClass.id,
      academicYearId: year.id,
      subjectId: rwamaganaSubject.id,
      subjectSchoolId: kigali.id,
      role: StaffAssignmentRole.SUBJECT_TEACHER,
    },
  }),
);

await mustReject(
  "the subject mirror column cannot point at a different school",
  () =>
    prisma.staffAssignment.create({
      data: {
        schoolId: kigali.id,
        staffMemberId: member.id,
        classId: kigaliClass.id,
        academicYearId: year.id,
        subjectId: rwamaganaSubject.id,
        subjectSchoolId: rwamagana.id,
        role: StaffAssignmentRole.SUBJECT_TEACHER,
      },
    }),
);

await mustReject(
  "a subject id without its school id is rejected",
  () =>
    prisma.$executeRaw`
      INSERT INTO "StaffAssignment"
        ("id", "schoolId", "staffMemberId", "classId", "academicYearId",
         "subjectId", "subjectSchoolId", "role", "isActive", "updatedAt")
      VALUES
        ('zz-pair-test', ${kigali.id}, ${member.id}, ${kigaliClass.id}, ${year.id},
         ${kigaliSubject.id}, NULL, 'SUBJECT_TEACHER', true, NOW())`,
);

console.log("\nAssignments — uniqueness rules");

const homeroom = await prisma.staffAssignment.create({
  data: {
    schoolId: kigali.id,
    staffMemberId: member.id,
    classId: kigaliClass.id,
    academicYearId: year.id,
    role: StaffAssignmentRole.CLASS_TEACHER,
    isActive: true,
  },
});
ok("class-teacher assignment created", Boolean(homeroom.id));

await mustReject(
  "the same class-teacher post cannot be created twice (NULLS NOT DISTINCT)",
  () =>
    prisma.staffAssignment.create({
      data: {
        schoolId: kigali.id,
        staffMemberId: member.id,
        classId: kigaliClass.id,
        academicYearId: year.id,
        role: StaffAssignmentRole.CLASS_TEACHER,
      },
    }),
);

const secondMember = await prisma.staffMember.create({
  data: {
    schoolId: kigali.id,
    staffNumber: `${MARK}-002`,
    name: "Teacher Second",
    gender: Gender.MALE,
    position: StaffPosition.TEACHER,
    employmentType: EmploymentType.FULL_TIME,
    hireDate: new Date("2024-02-01T00:00:00.000Z"),
  },
});

await mustReject(
  "a class cannot have two active class teachers in one year",
  () =>
    prisma.staffAssignment.create({
      data: {
        schoolId: kigali.id,
        staffMemberId: secondMember.id,
        classId: kigaliClass.id,
        academicYearId: year.id,
        role: StaffAssignmentRole.CLASS_TEACHER,
        isActive: true,
      },
    }),
);

await prisma.staffAssignment.update({
  where: { id: homeroom.id },
  data: { isActive: false, endedAt: new Date() },
});

const replacement = await prisma.staffAssignment.create({
  data: {
    schoolId: kigali.id,
    staffMemberId: secondMember.id,
    classId: kigaliClass.id,
    academicYearId: year.id,
    role: StaffAssignmentRole.CLASS_TEACHER,
    isActive: true,
  },
});
ok(
  "a replacement class teacher is allowed once the first post is ended",
  Boolean(replacement.id),
);
ok(
  "the ended assignment is kept as history",
  (await prisma.staffAssignment.count({
    where: { classId: kigaliClass.id, academicYearId: year.id, role: "CLASS_TEACHER" },
  })) === 2,
);

const subjectPost = await prisma.staffAssignment.create({
  data: {
    schoolId: kigali.id,
    staffMemberId: member.id,
    classId: otherKigaliClass.id,
    academicYearId: year.id,
    subjectId: kigaliSubject.id,
    subjectSchoolId: kigali.id,
    role: StaffAssignmentRole.SUBJECT_TEACHER,
  },
});
ok("a subject assignment in the same school is accepted", Boolean(subjectPost.id));

console.log("\nAttendance");

const day = new Date("2026-09-14T00:00:00.000Z");

await prisma.staffAttendanceRecord.create({
  data: {
    schoolId: kigali.id,
    staffMemberId: member.id,
    termId: term.id,
    date: day,
    status: StaffAttendanceStatus.LATE,
    minutesLate: 12,
    recordedById: recorder.id,
  },
});

await mustReject("one attendance record per staff member per day", () =>
  prisma.staffAttendanceRecord.create({
    data: {
      schoolId: kigali.id,
      staffMemberId: member.id,
      termId: term.id,
      date: day,
      status: StaffAttendanceStatus.PRESENT,
      recordedById: recorder.id,
    },
  }),
);

await mustReject("minutes late are rejected on a non-LATE record", () =>
  prisma.staffAttendanceRecord.create({
    data: {
      schoolId: kigali.id,
      staffMemberId: member.id,
      termId: term.id,
      date: new Date("2026-09-15T00:00:00.000Z"),
      status: StaffAttendanceStatus.PRESENT,
      minutesLate: 10,
      recordedById: recorder.id,
    },
  }),
);

await mustReject("a LATE record without minutes is rejected", () =>
  prisma.staffAttendanceRecord.create({
    data: {
      schoolId: kigali.id,
      staffMemberId: member.id,
      termId: term.id,
      date: new Date("2026-09-16T00:00:00.000Z"),
      status: StaffAttendanceStatus.LATE,
      recordedById: recorder.id,
    },
  }),
);

ok(
  "attendance carries the user who recorded it",
  (await prisma.staffAttendanceRecord.findFirst({
    where: { staffMemberId: member.id, date: day },
    select: { recordedById: true },
  }))?.recordedById === recorder.id,
);

console.log("\nLeave");

const leave = await prisma.staffLeaveRequest.create({
  data: {
    schoolId: kigali.id,
    staffMemberId: member.id,
    type: LeaveType.SICK,
    status: LeaveStatus.PENDING,
    startDate: new Date("2026-10-05T00:00:00.000Z"),
    endDate: new Date("2026-10-07T00:00:00.000Z"),
    requestedById: recorder.id,
  },
});
ok("leave request created", Boolean(leave.id));

await mustReject("leave cannot end before it starts", () =>
  prisma.staffLeaveRequest.create({
    data: {
      schoolId: kigali.id,
      staffMemberId: member.id,
      type: LeaveType.ANNUAL,
      startDate: new Date("2026-10-10T00:00:00.000Z"),
      endDate: new Date("2026-10-02T00:00:00.000Z"),
      requestedById: recorder.id,
    },
  }),
);

ok(
  "a pending request has no decision recorded",
  leave.decidedById === null && leave.decidedAt === null,
);

console.log("\nAdding staff — numbers and logins");

{
  const highest = await highestIssuedStaffSequence(
    prisma,
    kigali.id,
    kigali.studentNumberPrefix,
  );
  const suggested = formatStaffNumber(kigali.studentNumberPrefix, highest + 1);
  ok(
    "the suggested staff number continues the seeded series and is unused",
    highest > 0 &&
      (await prisma.staffMember.count({
        where: { schoolId: kigali.id, staffNumber: suggested },
      })) === 0,
    suggested,
  );
}

/** What `isUniqueViolation` in the Staff actions reads under the pg adapter. */
function violatedIndex(error: unknown): string {
  const meta = (error as { meta?: Record<string, unknown> }).meta as
    | {
        target?: unknown;
        driverAdapterError?: { cause?: { constraint?: { index?: unknown } } };
      }
    | undefined;

  return String(meta?.target ?? meta?.driverAdapterError?.cause?.constraint?.index ?? "");
}

async function violationOf(fn: () => Promise<unknown>) {
  try {
    await fn();
    return "accepted";
  } catch (error) {
    return violatedIndex(error);
  }
}

// The same three writes the action makes, in one transaction.
const login = await prisma.$transaction(async (tx) => {
  const user = await tx.user.create({
    data: {
      name: "Verify Login",
      email: `${LOGIN_MARK}-1@verify.demo`,
      passwordHash: "not-a-real-hash",
      mustChangePassword: true,
    },
  });

  await tx.schoolMembership.create({
    data: { userId: user.id, schoolId: kigali.id, role: "STAFF", isActive: true },
  });

  const profile = await tx.staffMember.create({
    data: {
      schoolId: kigali.id,
      staffNumber: `${MARK}-010`,
      name: "Login Verify",
      gender: Gender.MALE,
      position: StaffPosition.TEACHER,
      employmentType: EmploymentType.FULL_TIME,
      hireDate: new Date("2026-09-01T00:00:00.000Z"),
      userId: user.id,
    },
  });

  return { user, profile };
});

ok(
  "profile, account and STAFF membership are created together",
  login.profile.userId === login.user.id &&
    (await prisma.schoolMembership.findUnique({
      where: { userId_schoolId: { userId: login.user.id, schoolId: kigali.id } },
    }))?.role === "STAFF",
);

{
  const index = await violationOf(() =>
    prisma.staffMember.create({
      data: {
        schoolId: kigali.id,
        staffNumber: `${MARK}-011`,
        name: "Profile Second",
        gender: Gender.MALE,
        position: StaffPosition.TEACHER,
        employmentType: EmploymentType.FULL_TIME,
        hireDate: new Date("2026-09-01T00:00:00.000Z"),
        userId: login.user.id,
      },
    }),
  );
  ok("one login cannot back two profiles in one school", index.includes("userId"), index);
}

{
  const index = await violationOf(() =>
    prisma.schoolMembership.create({
      data: { userId: login.user.id, schoolId: kigali.id, role: "SCHOOL_ADMIN" },
    }),
  );
  ok("a second membership in the same school is rejected", index.includes("userId"), index);
}

{
  const index = await violationOf(() =>
    prisma.user.create({
      data: { name: "Clash", email: login.user.email, passwordHash: "x" },
    }),
  );
  ok("a duplicate login email is reported on the email index", index.includes("email"), index);
}

{
  // A staff-number clash on the last write must take the account with it.
  const email = `${LOGIN_MARK}-2@verify.demo`;
  const index = await violationOf(() =>
    prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: "Rolled Back", email, passwordHash: "x", mustChangePassword: true },
      });
      await tx.schoolMembership.create({
        data: { userId: user.id, schoolId: kigali.id, role: "STAFF" },
      });
      await tx.staffMember.create({
        data: {
          schoolId: kigali.id,
          staffNumber: `${MARK}-010`,
          name: "Back Rolled",
          gender: Gender.FEMALE,
          position: StaffPosition.TEACHER,
          employmentType: EmploymentType.FULL_TIME,
          hireDate: new Date("2026-09-01T00:00:00.000Z"),
          userId: user.id,
        },
      });
    }),
  );
  ok("a staff-number clash is reported on the staffNumber index", index.includes("staffNumber"), index);
  ok(
    "and leaves no orphan account behind",
    (await prisma.user.count({ where: { email } })) === 0,
  );
}

// ---------------------------------------------------------------------------
// Assignment form rules — pure validation, no database involved. These run in
// the browser for feedback and again inside the Server Action as the control.
// ---------------------------------------------------------------------------

console.log("\nAssignment validation rules");

function accepts(input: Record<string, unknown>) {
  return createAssignmentSchema.safeParse(input).success;
}

function rejectsOn(input: Record<string, unknown>, field: string) {
  const result = createAssignmentSchema.safeParse(input);

  if (result.success) return false;

  return Object.keys(result.error.flatten().fieldErrors).includes(field);
}

const base = { staffMemberId: "s1", classId: "c1" };

ok(
  "a subject teacher must name a subject",
  rejectsOn(
    { ...base, role: StaffAssignmentRole.SUBJECT_TEACHER, subjectId: "" },
    "subjectId",
  ),
);
ok(
  "a subject teacher with a subject is accepted",
  accepts({
    ...base,
    role: StaffAssignmentRole.SUBJECT_TEACHER,
    subjectId: "sub1",
  }),
);
ok(
  "a class teacher may not also carry a subject",
  rejectsOn(
    { ...base, role: StaffAssignmentRole.CLASS_TEACHER, subjectId: "sub1" },
    "subjectId",
  ),
);
ok(
  "a class teacher without a subject is accepted",
  accepts({ ...base, role: StaffAssignmentRole.CLASS_TEACHER, subjectId: "" }),
);
ok(
  "an assistant may omit the subject",
  accepts({ ...base, role: StaffAssignmentRole.ASSISTANT, subjectId: "" }),
);
ok(
  "a missing class is rejected",
  rejectsOn(
    { staffMemberId: "s1", classId: "", role: StaffAssignmentRole.ASSISTANT },
    "classId",
  ),
);
ok(
  "an unknown role is rejected",
  rejectsOn({ ...base, role: "PRINCIPAL_FOR_LIFE" }, "role"),
);
ok(
  "schoolId and subjectSchoolId are never accepted from the client",
  (() => {
    const result = createAssignmentSchema.safeParse({
      ...base,
      role: StaffAssignmentRole.ASSISTANT,
      schoolId: "another-school",
      subjectSchoolId: "another-school",
    });

    return (
      result.success &&
      !("schoolId" in result.data) &&
      !("subjectSchoolId" in result.data)
    );
  })(),
);

console.log("\nAttendance and leave validation rules");

function attendanceRejectsOn(input: Record<string, unknown>, field: string) {
  const result = recordAttendanceSchema.safeParse(input);
  if (result.success) return false;
  return Object.keys(result.error.flatten().fieldErrors).includes(field);
}

const attBase = { staffMemberId: "s1", date: "2026-09-14" };

ok(
  "a late record must say how many minutes",
  attendanceRejectsOn(
    { ...attBase, status: StaffAttendanceStatus.LATE, minutesLate: "" },
    "minutesLate",
  ),
);
ok(
  "minutes late are rejected on a present record",
  attendanceRejectsOn(
    { ...attBase, status: StaffAttendanceStatus.PRESENT, minutesLate: "15" },
    "minutesLate",
  ),
);
ok(
  "zero minutes late is rejected",
  attendanceRejectsOn(
    { ...attBase, status: StaffAttendanceStatus.LATE, minutesLate: "0" },
    "minutesLate",
  ),
);
ok(
  "a valid late record is accepted",
  recordAttendanceSchema.safeParse({
    ...attBase,
    status: StaffAttendanceStatus.LATE,
    minutesLate: "15",
  }).success,
);
ok(
  "a malformed date is rejected",
  attendanceRejectsOn(
    { ...attBase, date: "14/09/2026", status: StaffAttendanceStatus.PRESENT },
    "date",
  ),
);
ok(
  "termId is never accepted from the client",
  (() => {
    const result = recordAttendanceSchema.safeParse({
      ...attBase,
      status: StaffAttendanceStatus.PRESENT,
      termId: "some-other-term",
      recordedById: "someone-else",
    });

    return (
      result.success &&
      !("termId" in result.data) &&
      !("recordedById" in result.data)
    );
  })(),
);

ok(
  "leave ending before it starts is rejected",
  (() => {
    const result = createLeaveRequestSchema.safeParse({
      staffMemberId: "s1",
      type: LeaveType.ANNUAL,
      startDate: "2026-10-10",
      endDate: "2026-10-02",
    });

    return (
      !result.success &&
      Object.keys(result.error.flatten().fieldErrors).includes("endDate")
    );
  })(),
);
ok(
  "a single-day leave request is accepted",
  createLeaveRequestSchema.safeParse({
    staffMemberId: "s1",
    type: LeaveType.SICK,
    startDate: "2026-10-05",
    endDate: "2026-10-05",
  }).success,
);
ok(
  "only approve or reject count as decisions",
  !decideLeaveRequestSchema.safeParse({
    leaveRequestId: "l1",
    decision: LeaveStatus.PENDING,
  }).success &&
    !decideLeaveRequestSchema.safeParse({
      leaveRequestId: "l1",
      decision: LeaveStatus.CANCELLED,
    }).success &&
    decideLeaveRequestSchema.safeParse({
      leaveRequestId: "l1",
      decision: LeaveStatus.APPROVED,
    }).success,
);

// Monday 5 Oct 2026 to Friday 9 Oct 2026 is five working days; extending to the
// Sunday adds none.
ok(
  "working days exclude weekends",
  workingDaysBetween(
    new Date("2026-10-05T00:00:00.000Z"),
    new Date("2026-10-09T00:00:00.000Z"),
  ) === 5 &&
    workingDaysBetween(
      new Date("2026-10-05T00:00:00.000Z"),
      new Date("2026-10-11T00:00:00.000Z"),
    ) === 5 &&
    workingDaysBetween(
      new Date("2026-10-10T00:00:00.000Z"),
      new Date("2026-10-11T00:00:00.000Z"),
    ) === 0,
);

console.log("\nTerm derivation (what the action does instead of trusting a termId)");

const insideTerm = await prisma.term.findFirst({
  where: {
    schoolId: kigali.id,
    startDate: { lte: new Date("2026-09-14T00:00:00.000Z") },
    endDate: { gte: new Date("2026-09-14T00:00:00.000Z") },
  },
  select: { id: true, name: true },
});
ok("a date inside a term resolves to that term", insideTerm !== null, insideTerm?.name);

// Terms within an academic year are contiguous by design, so no date *inside*
// the school's calendar is termless. A date before the school's first academic
// year is, and that is what the action refuses.
const beforeCalendar = new Date(
  Date.UTC(academicYearStartYearFor(new Date()) - 5, 5, 15),
);
const outsideTerm = await prisma.term.findFirst({
  where: {
    schoolId: kigali.id,
    startDate: { lte: beforeCalendar },
    endDate: { gte: beforeCalendar },
  },
  select: { id: true },
});
ok(
  "a date outside the school's calendar resolves to no term",
  outsideTerm === null,
  beforeCalendar.toISOString().slice(0, 10),
);

const foreignTerm = await prisma.term.findFirst({
  where: {
    schoolId: rwamagana.id,
    id: term.id,
  },
  select: { id: true },
});
ok("this school's term is not found under another school", foreignTerm === null);

console.log("\nCleaning up");
await removeVerificationData();

ok(
  "verification data removed",
  (await prisma.staffMember.count({
    where: { staffNumber: { startsWith: MARK } },
  })) === 0 &&
    (await prisma.physicalClass.count({
      where: { name: { startsWith: "ZZ Staff Verify" } },
    })) === 0 &&
    (await prisma.user.count({
      where: { email: { startsWith: LOGIN_MARK } },
    })) === 0,
);

console.log(`\n${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
