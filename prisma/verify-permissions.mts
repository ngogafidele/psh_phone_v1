/**
 * Data-layer checks for student permissions.
 *
 * Runs against the real database: the composite foreign key that keeps a
 * permission inside its student's school, the CHECKs on the time window and
 * the return, the audit fields' RESTRICT, the conditional write behind "Mark
 * as returned", and that the status filters (`permissionStatusWhere`) select
 * exactly the rows `permissionStatus` would badge that way.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-permissions.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { Prisma, PrismaClient } from "../lib/generated/prisma/client.ts";
import { Gender, SmsProviderKind } from "../lib/generated/prisma/enums.ts";
import {
  PERMISSION_STATUSES,
  permissionStatus,
  permissionStatusWhere,
} from "../lib/permissions.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-permissions";
const USER_EMAIL = "zz-verify-permissions@verify.local";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

async function rejected(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) return error.code;
    return error instanceof Error ? error.message.split("\n").at(-1)!.slice(0, 60) : "error";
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

// Schools first: deleting them cascades to their permissions, which is what
// frees the throwaway user from the RESTRICT on grantedById.
async function cleanup() {
  await withRetry(() => prisma.school.deleteMany({ where: { slug: { startsWith: SLUG } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: USER_EMAIL } }));
}

const admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin@kigaliheights.demo" } });

async function schoolWithStudent(suffix: string, prefix: string) {
  const school = await prisma.school.create({
    data: {
      name: `[verify-permissions] ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      type: "PRIMARY",
      residency: "BOARDING",
      location: "Test",
      studentNumberPrefix: prefix,
    },
  });
  const student = await prisma.student.create({
    data: {
      schoolId: school.id,
      studentNumber: `${prefix}20260001`,
      name: `${suffix} Permission`,
      gender: Gender.FEMALE,
      dateOfBirth: new Date("2013-01-01T00:00:00Z"),
      admissionDate: new Date("2026-01-01T00:00:00Z"),
    },
  });

  return { school, student };
}

const hour = 60 * 60 * 1000;

try {
  await cleanup();

  const a = await schoolWithStudent("a", "ZZVPA");
  const b = await schoolWithStudent("b", "ZZVPB");
  const now = new Date();

  const base = {
    schoolId: a.school.id,
    studentId: a.student.id,
    destination: "Hospital",
    reason: "Check-up",
    grantedById: admin.id,
  };

  // -------------------------------------------------------------------------
  console.log("School isolation");

  ok(
    "a permission cannot name another school's student",
    (await rejected(() =>
      prisma.studentPermission.create({
        data: {
          ...base,
          studentId: b.student.id,
          departsAt: new Date(now.getTime() - hour),
          returnsBy: new Date(now.getTime() + hour),
        },
      }),
    )) !== null,
  );

  // -------------------------------------------------------------------------
  console.log("Constraints");

  ok(
    "the return cannot be before the departure",
    (await rejected(() =>
      prisma.studentPermission.create({
        data: { ...base, departsAt: now, returnsBy: new Date(now.getTime() - hour) },
      }),
    )) !== null,
  );
  ok(
    "nor at the same moment",
    (await rejected(() =>
      prisma.studentPermission.create({ data: { ...base, departsAt: now, returnsBy: now } }),
    )) !== null,
  );
  ok(
    "a return needs who confirmed it",
    (await rejected(() =>
      prisma.studentPermission.create({
        data: {
          ...base,
          departsAt: new Date(now.getTime() - 2 * hour),
          returnsBy: new Date(now.getTime() - hour),
          returnedAt: now,
        },
      }),
    )) !== null,
  );
  ok(
    "and who confirmed it needs a return",
    (await rejected(() =>
      prisma.studentPermission.create({
        data: {
          ...base,
          departsAt: new Date(now.getTime() - 2 * hour),
          returnsBy: new Date(now.getTime() - hour),
          returnRecordedById: admin.id,
        },
      }),
    )) !== null,
  );
  ok(
    "nobody returns before they left",
    (await rejected(() =>
      prisma.studentPermission.create({
        data: {
          ...base,
          departsAt: now,
          returnsBy: new Date(now.getTime() + hour),
          returnedAt: new Date(now.getTime() - hour),
          returnRecordedById: admin.id,
        },
      }),
    )) !== null,
  );

  const throwaway = await prisma.user.create({
    data: { email: USER_EMAIL, name: "Verify Permissions", passwordHash: "x" },
  });
  await prisma.studentPermission.create({
    data: {
      ...base,
      grantedById: throwaway.id,
      departsAt: new Date(now.getTime() + 10 * hour),
      returnsBy: new Date(now.getTime() + 11 * hour),
    },
  });
  ok(
    "the granting user cannot be deleted out from under the record",
    (await rejected(() => prisma.user.delete({ where: { id: throwaway.id } }))) === "P2003",
  );

  // -------------------------------------------------------------------------
  console.log("Status filters against real rows");

  // One row in each state, plus the one-hour boundaries either side of now.
  await prisma.studentPermission.createMany({
    data: [
      // out
      { ...base, departsAt: new Date(now.getTime() - hour), returnsBy: new Date(now.getTime() + hour) },
      // overdue
      { ...base, departsAt: new Date(now.getTime() - 3 * hour), returnsBy: new Date(now.getTime() - hour) },
      // upcoming
      { ...base, departsAt: new Date(now.getTime() + hour), returnsBy: new Date(now.getTime() + 2 * hour) },
      // returned late
      {
        ...base,
        departsAt: new Date(now.getTime() - 5 * hour),
        returnsBy: new Date(now.getTime() - 4 * hour),
        returnedAt: new Date(now.getTime() - 3 * hour),
        returnRecordedById: admin.id,
      },
    ],
  });

  const rows = await prisma.studentPermission.findMany({ where: { schoolId: a.school.id } });

  for (const status of PERMISSION_STATUSES) {
    const selected = await prisma.studentPermission.findMany({
      where: { schoolId: a.school.id, ...permissionStatusWhere(status, now) },
      select: { id: true },
    });
    const expected = rows.filter((row) => permissionStatus(row, now) === status).map((row) => row.id);
    const got = selected.map((row) => row.id);

    ok(
      `"${status}" selects exactly the rows badged ${status}`,
      got.length === expected.length && expected.every((id) => got.includes(id)),
      `${got.length} selected, ${expected.length} expected`,
    );
  }

  // -------------------------------------------------------------------------
  console.log("Mark as returned (the action's conditional write)");

  const markReturned = (id: string, schoolId: string, at = new Date()) =>
    prisma.studentPermission.updateMany({
      where: { id, schoolId, returnedAt: null, departsAt: { lte: at } },
      data: { returnedAt: at, returnRecordedById: admin.id },
    });

  const out = rows.find((row) => permissionStatus(row, now) === "out")!;
  const upcoming = rows.find(
    (row) => permissionStatus(row, now) === "upcoming" && row.grantedById === admin.id,
  )!;

  ok("another school cannot close it", (await markReturned(out.id, b.school.id)).count === 0);
  ok("a student who has not left cannot be marked back", (await markReturned(upcoming.id, a.school.id)).count === 0);
  ok("an open permission is closed", (await markReturned(out.id, a.school.id)).count === 1);
  ok("a second confirmation changes nothing", (await markReturned(out.id, a.school.id)).count === 0);

  const closed = await prisma.studentPermission.findUniqueOrThrow({ where: { id: out.id } });
  ok(
    "and the first confirmation's record stands",
    closed.returnRecordedById === admin.id && closed.returnedAt !== null && permissionStatus(closed) === "returned",
  );

  // -------------------------------------------------------------------------
  console.log("Guardian notices (SmsMessage about a permission)");

  const otherSchoolPermission = await prisma.studentPermission.create({
    data: {
      ...base,
      schoolId: b.school.id,
      studentId: b.student.id,
      departsAt: new Date(now.getTime() - hour),
      returnsBy: new Date(now.getTime() + hour),
    },
  });
  const notice = {
    schoolId: a.school.id,
    studentId: a.student.id,
    // The student relation's own copy of the school (since account_link_sms).
    studentSchoolId: a.school.id,
    toPhone: "+250788000000",
    body: "ZZ-VERIFY permission notice",
    creditsCharged: 0,
    provider: SmsProviderKind.LOG,
    requestedById: admin.id,
  };

  const sent = await prisma.smsMessage.create({
    data: { ...notice, permissionId: out.id, permissionSchoolId: a.school.id },
  });
  ok("a notice about the school's own permission is accepted", Boolean(sent.id));
  ok(
    "it is listed with its permission",
    (await prisma.studentPermission.findUniqueOrThrow({
      where: { id: out.id },
      include: { smsMessages: true },
    })).smsMessages.some((message) => message.id === sent.id),
  );
  ok(
    "a notice cannot be about another school's permission",
    (await rejected(() =>
      prisma.smsMessage.create({
        data: { ...notice, permissionId: otherSchoolPermission.id, permissionSchoolId: a.school.id },
      }),
    )) !== null,
  );
  ok(
    "nor claim that school through its copy",
    (await rejected(() =>
      prisma.smsMessage.create({
        data: { ...notice, permissionId: otherSchoolPermission.id, permissionSchoolId: b.school.id },
      }),
    )) !== null,
  );
  ok(
    "the permission id needs its school copy",
    (await rejected(() =>
      prisma.$executeRaw`INSERT INTO "SmsMessage" ("id", "schoolId", "studentId", "studentSchoolId", "permissionId", "toPhone", "body", "creditsCharged", "provider", "requestedById", "updatedAt")
        VALUES ('zz-verify-no-copy', ${a.school.id}, ${a.student.id}, ${a.school.id}, ${out.id}, '+250788000000', 'x', 0, 'LOG', ${admin.id}, now())`,
    )) !== null,
  );

  const broadcast = await prisma.smsBroadcast.create({
    data: { schoolId: a.school.id, body: "ZZ-VERIFY", requestedById: admin.id },
  });
  ok(
    "a notice cannot be about a permission and a broadcast at once",
    (await rejected(() =>
      prisma.smsMessage.create({
        data: {
          ...notice,
          permissionId: out.id,
          permissionSchoolId: a.school.id,
          broadcastId: broadcast.id,
          broadcastSchoolId: a.school.id,
        },
      }),
    )) !== null,
  );
  ok(
    "and a message about nothing is still refused",
    (await rejected(() => prisma.smsMessage.create({ data: notice }))) !== null,
  );
} finally {
  await cleanup().catch((error) => {
    console.error(`CLEANUP FAILED — schools ${SLUG}-* or user ${USER_EMAIL} may remain`, error);
    fail += 1;
  });
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
