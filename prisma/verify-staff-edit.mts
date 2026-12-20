/**
 * Editing a staff member's details (2026-12-11), against the real database.
 *
 * Runs `saveStaffDetails` (lib/staff-edit.ts), the very writes
 * `updateStaffMemberAction` makes, on throwaway schools: the login following
 * the name, email and phone, and the refusals that keep it able to sign in;
 * leaving, suspension and a teaching position given up, with what each ends;
 * coming back in post; nobody suspending themselves; the last administrator.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-staff-edit.mts
 */

import { createHash, randomBytes } from "node:crypto";

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { SchoolRole, StaffPosition, StaffStatus } from "../lib/generated/prisma/enums.ts";
import { normaliseRwandanPhone } from "../lib/messaging/provider.ts";
import { updateStaffMemberSchema } from "../lib/schemas/staff.ts";
import { saveStaffDetails } from "../lib/staff-edit.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-staffedit";
const EMAIL = "zz-verify-staffedit";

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
      await new Promise((resolve) => setTimeout(resolve, 2_000 * attempt));
    }
  }
}

async function cleanup() {
  const schools = await withRetry(() =>
    prisma.school.findMany({ where: { slug: { startsWith: SLUG } }, select: { id: true } }),
  );
  const ids = schools.map((school) => school.id);
  // By username too: one check takes a login's email away.
  const users = await withRetry(() =>
    prisma.user.findMany({
      where: {
        OR: [
          { email: { startsWith: EMAIL } },
          { email: { endsWith: "@staffedit.invalid" } },
          { username: { startsWith: "zz.verify.staffedit" } },
        ],
      },
      select: { id: true },
    }),
  );
  const userIds = users.map((user) => user.id);

  // Rows that hold a user or a subject by RESTRICT go first; the rest cascade
  // with the schools, then the users go.
  await withRetry(() => prisma.timetableEntry.deleteMany({ where: { schoolId: { in: ids } } }));
  await withRetry(() => prisma.subjectTeacher.deleteMany({ where: { schoolId: { in: ids } } }));
  await withRetry(() => prisma.staffAssignment.deleteMany({ where: { schoolId: { in: ids } } }));
  await withRetry(() =>
    prisma.accountLink.deleteMany({
      where: { OR: [{ userId: { in: userIds } }, { issuedById: { in: userIds } }] },
    }),
  );
  await withRetry(() => prisma.school.deleteMany({ where: { id: { in: ids } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }));
}

async function school(suffix: string) {
  const created = await prisma.school.create({
    data: {
      name: `[verify-staff-edit] ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      type: "PRIMARY_AND_SECONDARY",
      residency: "DAY",
      location: "Test",
      studentNumberPrefix: `ZZE${suffix.toUpperCase()}`,
    },
  });
  const year = await prisma.academicYear.create({
    data: {
      schoolId: created.id,
      name: "2026-2027",
      startDate: new Date("2026-09-01T00:00:00Z"),
      endDate: new Date("2027-08-31T00:00:00Z"),
      isCurrent: true,
    },
  });
  // A finished year, whose lessons are history and must be left alone.
  const lastYear = await prisma.academicYear.create({
    data: {
      schoolId: created.id,
      name: "2025-2026",
      startDate: new Date("2025-09-01T00:00:00Z"),
      endDate: new Date("2026-08-31T00:00:00Z"),
      isCurrent: false,
    },
  });
  return { id: created.id, yearId: year.id, lastYearId: lastYear.id };
}

let userCount = 0;

async function login(
  memberships: { schoolId: string; role: SchoolRole }[],
  extra: { username?: string; mustChangePassword?: boolean; email?: string | null } = {},
) {
  userCount += 1;
  return prisma.user.create({
    data: {
      name: `ZZ Login ${userCount}`,
      email: extra.email === undefined ? `${EMAIL}-${userCount}@sms.invalid` : extra.email,
      username: extra.username ?? null,
      phone: normaliseRwandanPhone("0788 000 111"),
      passwordHash: "verify-not-a-hash",
      mustChangePassword: extra.mustChangePassword ?? false,
      memberships: { create: memberships },
    },
  });
}

let staffCount = 0;

async function staff(schoolId: string, userId: string | null, position: StaffPosition = StaffPosition.TEACHER) {
  staffCount += 1;
  return prisma.staffMember.create({
    data: {
      schoolId,
      staffNumber: `ZZE-${staffCount}`,
      name: `ZZ Staff ${staffCount}`,
      gender: "FEMALE",
      position,
      employmentType: "FULL_TIME",
      hireDate: new Date("2020-01-01T00:00:00Z"),
      userId,
    },
  });
}

/** The form as it would arrive, for this staff member, with some changes. */
function form(member: { name: string; position: StaffPosition; status: StaffStatus }, changes: Record<string, string> = {}) {
  return updateStaffMemberSchema.parse({
    name: member.name,
    gender: "FEMALE",
    dateOfBirth: "",
    phone: "",
    email: "",
    position: member.position,
    employmentType: "FULL_TIME",
    department: "",
    qualification: "",
    hireDate: "2020-01-01",
    status: member.status,
    endDate: "",
    ...changes,
  });
}

async function membershipActive(userId: string, schoolId: string) {
  const row = await prisma.schoolMembership.findUnique({
    where: { userId_schoolId: { userId, schoolId } },
    select: { isActive: true },
  });
  return row?.isActive ?? null;
}

await cleanup();

try {
  const a = await school("a");
  const b = await school("b");
  const admin = await login([{ schoolId: a.id, role: SchoolRole.SCHOOL_ADMIN }]);
  const save = (staffMemberId: string, data: ReturnType<typeof form>, actor = admin.id, actorRole: SchoolRole | "SYSTEM_MONITOR" = SchoolRole.SCHOOL_ADMIN) =>
    saveStaffDetails(prisma, { schoolId: a.id, staffMemberId, actorId: actor, actorRole, data });

  // -------------------------------------------------------------------------
  console.log("Details and the login");

  const teacherLogin = await login([{ schoolId: a.id, role: SchoolRole.STAFF }]);
  const teacher = await staff(a.id, teacherLogin.id);

  const saved = await save(
    teacher.id,
    form(teacher, { name: "ZZ Renamed Teacher", email: "renamed@staffedit.invalid", phone: "0788 222 333", department: "Sciences" }),
  );
  const afterSave = await prisma.staffMember.findUniqueOrThrow({ where: { id: teacher.id } });
  const loginAfter = await prisma.user.findUniqueOrThrow({ where: { id: teacherLogin.id } });
  ok("details are saved", saved.ok && afterSave.name === "ZZ Renamed Teacher" && afterSave.department === "Sciences");
  ok(
    "the login takes the name, email and phone",
    loginAfter.name === "ZZ Renamed Teacher" &&
      loginAfter.email === "renamed@staffedit.invalid" &&
      loginAfter.phone === normaliseRwandanPhone("0788 222 333"),
  );

  const taken = await save(teacher.id, form(afterSave, { email: admin.email!, phone: "0788 222 333", name: "ZZ Should Not Save" }));
  ok(
    "an email another account uses is refused, and nothing is written",
    !taken.ok &&
      taken.fieldErrors?.email?.[0] === "Another account already uses this email." &&
      (await prisma.staffMember.findUniqueOrThrow({ where: { id: teacher.id } })).name === "ZZ Renamed Teacher",
  );

  const lockedOut = await save(teacher.id, form(afterSave, { phone: "0788 222 333" }));
  ok(
    "an email the login signs in with cannot be removed",
    !lockedOut.ok && lockedOut.fieldErrors?.email?.[0] === "Their login signs in with this email, so it cannot be removed.",
  );

  const usernameLogin = await login([{ schoolId: a.id, role: SchoolRole.STAFF }], { username: "zz.verify.staffedit" });
  const withUsername = await staff(a.id, usernameLogin.id);
  ok(
    "with a username, the email can go while a mobile remains",
    (await save(withUsername.id, form(withUsername, { phone: "0788 444 555" }))).ok &&
      (await prisma.user.findUniqueOrThrow({ where: { id: usernameLogin.id } })).email === null,
  );
  const nowhere = await save(withUsername.id, form(withUsername, { phone: "0252 123 456" }));
  ok(
    "a login is never left with no email and no mobile",
    !nowhere.ok && nowhere.fieldErrors?.email?.[0] === "Their login needs an email or a Rwandan mobile number to send its links to.",
  );

  const sharedLogin = await login([
    { schoolId: a.id, role: SchoolRole.STAFF },
    { schoolId: b.id, role: SchoolRole.STAFF },
  ]);
  const shared = await staff(a.id, sharedLogin.id);
  const sharedSaved = await save(shared.id, form(shared, { name: "ZZ Shared Renamed", email: "shared@staffedit.invalid" }));
  const sharedAfter = await prisma.user.findUniqueOrThrow({ where: { id: sharedLogin.id } });
  ok(
    "an administrator leaves a login shared with another school as it is",
    sharedSaved.ok && sharedAfter.name === sharedLogin.name && sharedAfter.email === sharedLogin.email,
  );
  ok(
    "…a monitor changes it",
    (await save(shared.id, form(shared, { name: "ZZ Shared Renamed", email: "shared@staffedit.invalid" }), admin.id, "SYSTEM_MONITOR")).ok &&
      (await prisma.user.findUniqueOrThrow({ where: { id: sharedLogin.id } })).email === "shared@staffedit.invalid",
  );

  // -------------------------------------------------------------------------
  console.log("A position typed in for Other (2026-12-11)");

  const driver = await staff(a.id, null, StaffPosition.SUPPORT);
  ok(
    "Other is saved with its typed title",
    (await save(driver.id, form(driver, { position: "OTHER", positionOther: "Driver" }))).ok &&
      (await prisma.staffMember.findUniqueOrThrow({ where: { id: driver.id } })).positionOther === "Driver",
  );
  ok(
    "moving off Other clears the title",
    (await save(driver.id, form({ ...driver, position: StaffPosition.OTHER }, { position: "SUPPORT" }))).ok &&
      (await prisma.staffMember.findUniqueOrThrow({ where: { id: driver.id } })).positionOther === null,
  );
  const titleRefused = async (data: { position?: StaffPosition; positionOther: string }) => {
    try {
      await prisma.staffMember.update({ where: { id: driver.id }, data });
      return false;
    } catch (error) {
      return JSON.stringify((error as { meta?: unknown }).meta ?? "").includes("StaffMember_positionOther_check");
    }
  };
  ok("the database refuses a title on any position but Other", await titleRefused({ positionOther: "Driver" }));
  ok("…an untrimmed title", await titleRefused({ position: StaffPosition.OTHER, positionOther: " Driver" }));
  ok("…and a 61-character one", await titleRefused({ position: StaffPosition.OTHER, positionOther: "x".repeat(61) }));

  // -------------------------------------------------------------------------
  console.log("Status, position and what they end");

  const room = await prisma.physicalClass.create({
    data: { schoolId: a.id, academicYearId: a.yearId, name: "S1 A", level: "Senior 1", section: "SECONDARY", capacity: 40 },
  });
  const oldRoom = await prisma.physicalClass.create({
    data: { schoolId: a.id, academicYearId: a.lastYearId, name: "S1 A", level: "Senior 1", section: "SECONDARY", capacity: 40 },
  });
  // One subject each: a subject has one current teacher a year
  // (SubjectTeacher_one_current).
  async function teaching(staffMemberId: string) {
    const maths = await prisma.subject.create({
      data: { schoolId: a.id, level: "Senior 1", name: `Subject of ${staffMemberId}`, maxMarks: 100, section: "SECONDARY" },
    });
    const post = await prisma.staffAssignment.create({
      data: { schoolId: a.id, staffMemberId, classId: room.id, academicYearId: a.yearId, subjectId: maths.id, subjectSchoolId: a.id },
    });
    const level = await prisma.subjectTeacher.create({
      data: { schoolId: a.id, subjectId: maths.id, staffMemberId, academicYearId: a.yearId, assignedById: admin.id },
    });
    const lessonIn = (classId: string, academicYearId: string, weekday: number) =>
      prisma.timetableEntry.create({
        data: {
          schoolId: a.id,
          academicYearId,
          classId,
          weekday,
          period: 1,
          startMinute: 450,
          endMinute: 500,
          subjectId: maths.id,
          staffMemberId,
          staffSchoolId: a.id,
          createdById: admin.id,
          updatedById: admin.id,
          updatedAt: new Date("2026-09-01T00:00:00Z"),
        },
      });
    return {
      post,
      level,
      lesson: await lessonIn(room.id, a.yearId, staffCount % 5 + 1),
      oldLesson: await lessonIn(oldRoom.id, a.lastYearId, staffCount % 5 + 1),
    };
  }

  async function teachingNow(rows: Awaited<ReturnType<typeof teaching>>) {
    const [post, level, lesson, oldLesson] = await Promise.all([
      prisma.staffAssignment.findUniqueOrThrow({ where: { id: rows.post.id } }),
      prisma.subjectTeacher.findUniqueOrThrow({ where: { id: rows.level.id } }),
      prisma.timetableEntry.findUniqueOrThrow({ where: { id: rows.lesson.id } }),
      prisma.timetableEntry.findUniqueOrThrow({ where: { id: rows.oldLesson.id } }),
    ]);
    return { post, level, lesson, oldLesson };
  }

  // Teacher to Bursar.
  const movingLogin = await login([{ schoolId: a.id, role: SchoolRole.STAFF }]);
  const moving = await staff(a.id, movingLogin.id);
  const movingRows = await teaching(moving.id);
  ok("a teaching position given up is saved", (await save(moving.id, form(moving, { position: "BURSAR", email: movingLogin.email! }))).ok);
  const moved = await teachingNow(movingRows);
  ok("…its posts and its subject on the level are ended", !moved.post.isActive && moved.post.endedAt !== null && !moved.level.isActive);
  ok(
    "…this year's lesson stays without a teacher, its version moved on",
    moved.lesson.staffMemberId === null && moved.lesson.staffSchoolId === null && moved.lesson.updatedAt > movingRows.lesson.updatedAt,
  );
  ok("…last year's lesson is left as taught", moved.oldLesson.staffMemberId === moving.id);
  ok("…the login keeps its access", (await membershipActive(movingLogin.id, a.id)) === true);

  // Suspension, then back to Active.
  const suspendedLogin = await login([{ schoolId: a.id, role: SchoolRole.STAFF }]);
  const suspended = await staff(a.id, suspendedLogin.id);
  const suspendedRows = await teaching(suspended.id);
  ok("suspension is saved", (await save(suspended.id, form(suspended, { status: "SUSPENDED", email: suspendedLogin.email! }))).ok);
  const whileSuspended = await teachingNow(suspendedRows);
  ok("…the login loses access to the school", (await membershipActive(suspendedLogin.id, a.id)) === false);
  ok("…posts and lessons are kept", whileSuspended.post.isActive && whileSuspended.level.isActive && whileSuspended.lesson.staffMemberId === suspended.id);
  ok(
    "back to Active gives the access back",
    (await save(suspended.id, form({ ...suspended, status: StaffStatus.SUSPENDED }, { status: "ACTIVE", email: suspendedLogin.email! }))).ok &&
      (await membershipActive(suspendedLogin.id, a.id)) === true,
  );

  // Resigning, with an unused account link.
  const leavingLogin = await login([{ schoolId: a.id, role: SchoolRole.STAFF }], { mustChangePassword: true });
  const leaving = await staff(a.id, leavingLogin.id);
  const leavingRows = await teaching(leaving.id);
  const link = await prisma.accountLink.create({
    data: {
      userId: leavingLogin.id,
      purpose: "SETUP",
      tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      tokenEncrypted: "v1.verify.copy.only",
      expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000),
      issuedById: admin.id,
    },
  });
  ok(
    "resigning is saved with its end date",
    (await save(leaving.id, form(leaving, { status: "RESIGNED", endDate: "2026-12-11", email: leavingLogin.email! }))).ok &&
      (await prisma.staffMember.findUniqueOrThrow({ where: { id: leaving.id } })).endDate?.toISOString().slice(0, 10) === "2026-12-11",
  );
  const left = await teachingNow(leavingRows);
  ok("…teaching is ended and this year's lesson loses its teacher", !left.post.isActive && !left.level.isActive && left.lesson.staffMemberId === null);
  ok("…the login loses access to the school", (await membershipActive(leavingLogin.id, a.id)) === false);
  const linkAfter = await prisma.accountLink.findUniqueOrThrow({ where: { id: link.id } });
  ok("…its unused account link is revoked and its copy erased", linkAfter.revokedAt !== null && linkAfter.tokenEncrypted === null);
  ok(
    "back to Active clears the end date and gives access back, not the posts",
    (await save(leaving.id, form({ ...leaving, status: StaffStatus.RESIGNED }, { status: "ACTIVE", email: leavingLogin.email! }))).ok &&
      (await prisma.staffMember.findUniqueOrThrow({ where: { id: leaving.id } })).endDate === null &&
      (await membershipActive(leavingLogin.id, a.id)) === true &&
      !(await prisma.staffAssignment.findUniqueOrThrow({ where: { id: leavingRows.post.id } })).isActive,
  );

  // -------------------------------------------------------------------------
  console.log("Refusals");

  const self = await staff(a.id, admin.id, StaffPosition.HEAD_TEACHER);
  const selfSuspend = await save(self.id, form(self, { status: "SUSPENDED", email: admin.email! }));
  ok(
    "nobody suspends themselves",
    !selfSuspend.ok &&
      selfSuspend.fieldErrors?.status?.[0] === "You cannot suspend yourself or mark yourself as having left." &&
      (await prisma.staffMember.findUniqueOrThrow({ where: { id: self.id } })).status === StaffStatus.ACTIVE,
  );

  // The admin is this school's only administrator: a monitor marking them as
  // having left is refused, and everything rolls back.
  const otherActor = await login([{ schoolId: b.id, role: SchoolRole.STAFF }]);
  const lastAdmin = await save(
    self.id,
    form(self, { status: "RETIRED", endDate: "2026-12-11", email: admin.email! }),
    otherActor.id,
    "SYSTEM_MONITOR",
  );
  ok(
    "the school's last active administrator cannot be marked as having left",
    !lastAdmin.ok &&
      lastAdmin.error.startsWith("This is the school's only active administrator") &&
      (await prisma.staffMember.findUniqueOrThrow({ where: { id: self.id } })).status === StaffStatus.ACTIVE &&
      (await membershipActive(admin.id, a.id)) === true,
  );

  const elsewhere = await staff(b.id, null);
  const crossSchool = await save(elsewhere.id, form(elsewhere, { name: "ZZ Not Here" }));
  ok(
    "another school's staff member is not found",
    !crossSchool.ok &&
      crossSchool.error === "That staff member does not belong to this school." &&
      (await prisma.staffMember.findUniqueOrThrow({ where: { id: elsewhere.id } })).name !== "ZZ Not Here",
  );
} finally {
  await cleanup();
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
