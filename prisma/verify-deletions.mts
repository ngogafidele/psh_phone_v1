/**
 * Soft deletion by System Monitors (2026-10-22), against the real database.
 *
 * The Server Actions in lib/actions/deletions.ts import `next/cache` and `@/`
 * modules, so plain node cannot load them; this replays their writes and the
 * filters the pages read with (`COUNTED_RECORDS` and `deletedAt: null`), and
 * checks the constraints behind them.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-deletions.mts
 */

import { createHash, randomBytes } from "node:crypto";

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { pointsFromDeductions } from "../lib/discipline.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import {
  EmploymentType,
  Gender,
  SchoolRole,
  StaffPosition,
} from "../lib/generated/prisma/enums.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const MARKER = "ZZ-VERIFY-DEL";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

async function rejects(write: () => Promise<unknown>) {
  try {
    await write();
    return false;
  } catch {
    return true;
  }
}

const kigali = await prisma.school.findUniqueOrThrow({
  where: { slug: "kigali-heights-academy" },
});
const year = await prisma.academicYear.findFirstOrThrow({
  where: { schoolId: kigali.id, isCurrent: true },
});
const term = await prisma.term.findFirstOrThrow({
  where: { schoolId: kigali.id, isCurrent: true },
});
const violation = await prisma.violation.findFirstOrThrow({ where: { schoolId: kigali.id } });
const monitor = await prisma.user.findUniqueOrThrow({ where: { email: "monitor@sms.demo" } });
const admin = await prisma.user.findUniqueOrThrow({
  where: { email: "admin@kigaliheights.demo" },
});

async function removeVerificationData() {
  for (let attempt = 1; ; attempt++) {
    try {
      // Records and enrolments cascade with the student; assignments and the
      // membership go with the staff member and the account.
      await prisma.student.deleteMany({
        where: { schoolId: kigali.id, studentNumber: { startsWith: MARKER } },
      });
      await prisma.staffMember.deleteMany({
        where: { schoolId: kigali.id, staffNumber: { startsWith: MARKER } },
      });
      await prisma.user.deleteMany({ where: { email: { startsWith: "zz-verify-del" } } });
      await prisma.physicalClass.deleteMany({
        where: { schoolId: kigali.id, name: { startsWith: MARKER } },
      });
      return;
    } catch (error) {
      if (attempt >= 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
}

// What the pages count: lib/queries/discipline.ts, COUNTED_RECORDS.
const COUNTED_RECORDS = { deletedAt: null, student: { deletedAt: null } } as const;

async function pointsNow(studentId: string) {
  const sum = await prisma.disciplineRecord.aggregate({
    where: { schoolId: kigali.id, studentId, termId: term.id, ...COUNTED_RECORDS },
    _sum: { pointsDeducted: true },
  });
  return pointsFromDeductions(sum._sum.pointsDeducted ?? 0).current;
}

await removeVerificationData();

try {
  const room = await prisma.physicalClass.create({
    data: {
      schoolId: kigali.id,
      academicYearId: year.id,
      name: `${MARKER} Class`,
      level: "Senior 1",
      capacity: 40,
    },
  });
  const student = await prisma.student.create({
    data: {
      schoolId: kigali.id,
      studentNumber: `${MARKER}-S1`,
      name: "ZZ Verify Deleted Student",
      gender: Gender.FEMALE,
      admissionDate: new Date("2026-09-01"),
      enrollments: {
        create: { classId: room.id, academicYearId: year.id },
      },
    },
  });
  const [kept, removed] = await Promise.all(
    [3, 5].map((points) =>
      prisma.disciplineRecord.create({
        data: {
          schoolId: kigali.id,
          studentId: student.id,
          violationId: violation.id,
          termId: term.id,
          recordedById: admin.id,
          pointsDeducted: points,
          occurredAt: new Date(term.startDate),
        },
      }),
    ),
  );

  console.log("Deleting a discipline record");

  ok("before: both records count", (await pointsNow(student.id)) === 40 - 8);

  // deleteDisciplineRecordAction
  const deleteRecord = () =>
    prisma.disciplineRecord.updateMany({
      where: { id: removed!.id, schoolId: kigali.id, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: monitor.id },
    });
  ok("the record is marked deleted", (await deleteRecord()).count === 1);
  ok("its points come back", (await pointsNow(student.id)) === 40 - 3);
  ok(
    "it leaves the history the pages read",
    (
      await prisma.disciplineRecord.findMany({
        where: { studentId: student.id, termId: term.id, ...COUNTED_RECORDS },
      })
    ).map((record) => record.id).join() === kept!.id,
  );
  ok("deleting it twice does nothing", (await deleteRecord()).count === 0);
  ok(
    "the row is still there",
    (await prisma.disciplineRecord.count({ where: { id: removed!.id } })) === 1,
  );

  // restoreDisciplineRecordAction
  await prisma.disciplineRecord.updateMany({
    where: { id: removed!.id, schoolId: kigali.id, deletedAt: { not: null } },
    data: { deletedAt: null, deletedById: null },
  });
  ok("restored, its points are taken again", (await pointsNow(student.id)) === 40 - 8);

  console.log("\nDeleting a student");

  // deleteStudentAction, as one transaction.
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.student.updateMany({
      where: { id: student.id, schoolId: kigali.id, deletedAt: null },
      data: { deletedAt: now, deletedById: monitor.id },
    });
    await tx.studentClassEnrollment.updateMany({
      where: { schoolId: kigali.id, studentId: student.id, isActive: true },
      data: { isActive: false, endedAt: now },
    });
  });

  const enrolment = await prisma.studentClassEnrollment.findFirstOrThrow({
    where: { studentId: student.id },
  });
  ok(
    "their enrolment is ended, not deleted",
    !enrolment.isActive && enrolment.endedAt?.getTime() === now.getTime(),
  );
  ok(
    "they are on no roster",
    (await prisma.student.count({ where: { schoolId: kigali.id, deletedAt: null, id: student.id } })) === 0,
  );
  ok(
    "their records count nowhere",
    (await prisma.disciplineRecord.count({ where: { studentId: student.id, ...COUNTED_RECORDS } })) === 0,
  );
  ok(
    "and stay in the database",
    (await prisma.disciplineRecord.count({ where: { studentId: student.id } })) === 2,
  );
  ok(
    "their student number stays taken",
    await rejects(() =>
      prisma.student.create({
        data: {
          schoolId: kigali.id,
          studentNumber: `${MARKER}-S1`,
          name: "ZZ Verify Number Reuse",
          admissionDate: new Date(),
        },
      }),
    ),
  );

  await prisma.student.updateMany({
    where: { id: student.id, deletedAt: { not: null } },
    data: { deletedAt: null, deletedById: null },
  });
  ok(
    "restored, they come back with their points and no class",
    (await pointsNow(student.id)) === 40 - 8 &&
      (await prisma.studentClassEnrollment.count({ where: { studentId: student.id, isActive: true } })) === 0,
  );

  console.log("\nDeleting a staff member with a login");

  const account = await prisma.user.create({
    data: {
      email: "zz-verify-del-staff@verify.invalid",
      name: "ZZ Verify Deleted Staff",
      passwordHash: "unusable",
      memberships: { create: { schoolId: kigali.id, role: SchoolRole.STAFF } },
    },
  });
  const member = await prisma.staffMember.create({
    data: {
      schoolId: kigali.id,
      staffNumber: `${MARKER}-T1`,
      name: "ZZ Verify Deleted Staff",
      gender: Gender.MALE,
      position: StaffPosition.TEACHER,
      employmentType: EmploymentType.FULL_TIME,
      hireDate: new Date("2025-01-06"),
      userId: account.id,
      assignments: {
        create: {
          classId: room.id,
          academicYearId: year.id,
          role: "CLASS_TEACHER",
        },
      },
    },
  });

  // An unused setup link, as a new staff login gets.
  const openLink = (userId: string) =>
    prisma.accountLink.create({
      data: {
        userId,
        purpose: "SETUP",
        tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
        tokenEncrypted: "v1.verify.copy.only",
        expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
        issuedById: monitor.id,
      },
    });

  // deleteStaffMemberAction, without the School lock (no race here).
  const deleteStaff = (memberId: string, userId: string) =>
    prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.staffMember.update({
        where: { id: memberId },
        data: { deletedAt: now, deletedById: monitor.id },
      });
      await tx.staffAssignment.updateMany({
        where: { schoolId: kigali.id, staffMemberId: memberId, isActive: true },
        data: { isActive: false, endedAt: now },
      });
      await tx.schoolMembership.updateMany({
        where: { userId, schoolId: kigali.id, isActive: true },
        data: { isActive: false },
      });
      const elsewhere = await tx.schoolMembership.count({
        where: { userId, isActive: true, schoolId: { not: kigali.id } },
      });
      if (elsewhere === 0) {
        await tx.accountLink.updateMany({
          where: { userId, usedAt: null, revokedAt: null },
          data: { revokedAt: now, tokenEncrypted: null },
        });
      }
    });

  const link = await openLink(account.id);
  await deleteStaff(member.id, account.id);
  const linkAfter = await prisma.accountLink.findUniqueOrThrow({ where: { id: link.id } });
  ok(
    "their unused account link is revoked, its copy erased",
    linkAfter.revokedAt !== null && linkAfter.tokenEncrypted === null && linkAfter.usedAt === null,
  );
  ok(
    "and no open link is left for the account",
    (await prisma.accountLink.count({ where: { userId: account.id, usedAt: null, revokedAt: null } })) === 0,
  );

  ok(
    "their teaching post is ended",
    (await prisma.staffAssignment.count({ where: { staffMemberId: member.id, isActive: true } })) === 0,
  );
  ok(
    "their login loses this school",
    (await prisma.schoolMembership.findFirstOrThrow({ where: { userId: account.id, schoolId: kigali.id } }))
      .isActive === false,
  );

  // restoreStaffMemberAction
  await prisma.staffMember.update({
    where: { id: member.id },
    data: { deletedAt: null, deletedById: null },
  });
  await prisma.schoolMembership.updateMany({
    where: {
      userId: account.id,
      schoolId: kigali.id,
      user: { isActive: true, systemRole: "USER" },
    },
    data: { isActive: true },
  });
  ok(
    "restored, the login has this school again and the post stays ended",
    (await prisma.schoolMembership.findFirstOrThrow({ where: { userId: account.id, schoolId: kigali.id } }))
      .isActive &&
      (await prisma.staffAssignment.count({ where: { staffMemberId: member.id, isActive: true } })) === 0,
  );
  ok(
    "and the revoked link stays revoked",
    (await prisma.accountLink.findUniqueOrThrow({ where: { id: link.id } })).revokedAt !== null,
  );

  console.log("\nDeleting a staff member whose login has another school");

  const rwamagana = await prisma.school.findUniqueOrThrow({
    where: { slug: "rwamagana-girls-school" },
  });
  const shared = await prisma.user.create({
    data: {
      email: "zz-verify-del-shared@verify.invalid",
      name: "ZZ Verify Shared Staff",
      passwordHash: "unusable",
      memberships: {
        create: [
          { schoolId: kigali.id, role: SchoolRole.STAFF },
          { schoolId: rwamagana.id, role: SchoolRole.STAFF },
        ],
      },
    },
  });
  const sharedMember = await prisma.staffMember.create({
    data: {
      schoolId: kigali.id,
      staffNumber: `${MARKER}-T2`,
      name: "ZZ Verify Shared Staff",
      gender: Gender.FEMALE,
      position: StaffPosition.TEACHER,
      employmentType: EmploymentType.PART_TIME,
      hireDate: new Date("2025-01-06"),
      userId: shared.id,
    },
  });
  const sharedLink = await openLink(shared.id);
  await deleteStaff(sharedMember.id, shared.id);
  const sharedAfter = await prisma.accountLink.findUniqueOrThrow({ where: { id: sharedLink.id } });
  ok(
    "their link is kept for the other school",
    sharedAfter.revokedAt === null && sharedAfter.tokenEncrypted !== null,
  );
  ok(
    "and only this school's access ends",
    (await prisma.schoolMembership.count({ where: { userId: shared.id, isActive: true } })) === 1,
  );

  console.log("\nThe database, without the code");

  ok(
    "refuses a deleted student with no one named",
    await rejects(() =>
      prisma.student.update({ where: { id: student.id }, data: { deletedAt: new Date() } }),
    ),
  );
  ok(
    "refuses a deleter with no time",
    await rejects(() =>
      prisma.staffMember.update({ where: { id: member.id }, data: { deletedById: monitor.id } }),
    ),
  );
  ok(
    "refuses a half-deleted discipline record",
    await rejects(() =>
      prisma.disciplineRecord.update({ where: { id: kept!.id }, data: { deletedAt: new Date() } }),
    ),
  );

  // A user whose only tie is having deleted the record.
  const deleter = await prisma.user.create({
    data: {
      email: "zz-verify-del-deleter@verify.invalid",
      name: "ZZ Verify Deleter",
      passwordHash: "unusable",
    },
  });
  await prisma.disciplineRecord.update({
    where: { id: kept!.id },
    data: { deletedAt: new Date(), deletedById: deleter.id },
  });
  ok(
    "the deleter cannot be removed from under the record",
    await rejects(() => prisma.user.delete({ where: { id: deleter.id } })),
  );
} finally {
  console.log("\nCleaning up");
  await removeVerificationData();
  ok(
    "verification data removed",
    (await prisma.student.count({ where: { studentNumber: { startsWith: MARKER } } })) === 0,
  );
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
