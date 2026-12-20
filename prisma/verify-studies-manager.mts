/**
 * Studies managers (2026-12-16), against the real database.
 *
 * Runs `setStudiesManager` (lib/studies-manager.ts), the very write
 * `setStudiesManagerAction` makes, on a staff member already in the database,
 * and reads them back as `findOwnStaffMember` does for `managesStudies`:
 * switching on and off with who and when recorded, the DOS refused, another
 * school's record refused, and the CHECK that keeps who and when together.
 *
 * It borrows an existing non-DOS staff member in post and puts their values
 * back on exit, whatever happens.
 *
 *   node prisma/verify-studies-manager.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { SchoolRole, StaffPosition, StaffStatus } from "../lib/generated/prisma/enums.ts";
import { managesStudies } from "../lib/staff.ts";
import { setStudiesManager } from "../lib/studies-manager.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

const member = await prisma.staffMember.findFirst({
  where: {
    deletedAt: null,
    position: StaffPosition.TEACHER,
    status: StaffStatus.ACTIVE,
    studiesManager: false,
  },
  select: {
    id: true,
    schoolId: true,
    studiesManager: true,
    studiesManagerSetAt: true,
    studiesManagerSetById: true,
  },
});
const dos = await prisma.staffMember.findFirst({
  where: { deletedAt: null, position: StaffPosition.DOS },
  select: { id: true, schoolId: true },
});
const actor = await prisma.user.findFirst({ select: { id: true } });
const otherSchool = member
  ? await prisma.school.findFirst({ where: { id: { not: member.schoolId } }, select: { id: true } })
  : null;

if (!member || !actor) {
  console.log("No active teacher or no user to borrow; nothing checked.");
  await prisma.$disconnect();
  process.exit(1);
}

const own = () =>
  prisma.staffMember.findFirst({
    where: { id: member.id },
    select: {
      position: true,
      status: true,
      studiesManager: true,
      studiesManagerSetAt: true,
      studiesManagerSetById: true,
    },
  });

try {
  console.log("Switching on");
  ok("a teacher does not manage Studies to begin with", !managesStudies(SchoolRole.STAFF, await own()));
  const on = await setStudiesManager(prisma, {
    schoolId: member.schoolId,
    staffMemberId: member.id,
    actorId: actor.id,
    on: true,
  });
  const afterOn = await own();
  ok("switching on succeeds", on.ok);
  ok("the flag is on", afterOn?.studiesManager === true);
  ok("who and when are recorded", afterOn?.studiesManagerSetById === actor.id && afterOn.studiesManagerSetAt !== null);
  ok("the teacher now manages Studies", managesStudies(SchoolRole.STAFF, afterOn));
  ok(
    "not while suspended",
    !managesStudies(SchoolRole.STAFF, afterOn && { ...afterOn, status: StaffStatus.SUSPENDED }),
  );

  const again = await setStudiesManager(prisma, {
    schoolId: member.schoolId,
    staffMemberId: member.id,
    actorId: actor.id,
    on: true,
  });
  const afterAgain = await own();
  ok(
    "switching on again changes nothing",
    again.ok && afterAgain?.studiesManagerSetAt?.getTime() === afterOn?.studiesManagerSetAt?.getTime(),
  );

  console.log("Switching off");
  const off = await setStudiesManager(prisma, {
    schoolId: member.schoolId,
    staffMemberId: member.id,
    actorId: actor.id,
    on: false,
  });
  const afterOff = await own();
  ok("switching off succeeds", off.ok);
  ok("the flag is off, and who stopped it is kept", afterOff?.studiesManager === false && afterOff.studiesManagerSetById === actor.id);
  ok("the teacher no longer manages Studies", !managesStudies(SchoolRole.STAFF, afterOff));

  console.log("Refusals");
  if (dos) {
    const refused = await setStudiesManager(prisma, {
      schoolId: dos.schoolId,
      staffMemberId: dos.id,
      actorId: actor.id,
      on: true,
    });
    ok("the DOS is refused", !refused.ok);
  } else {
    console.log("  SKIP  no DOS in the database");
  }

  if (otherSchool) {
    const elsewhere = await setStudiesManager(prisma, {
      schoolId: otherSchool.id,
      staffMemberId: member.id,
      actorId: actor.id,
      on: true,
    });
    const untouched = await own();
    ok("another school's staff member is refused and untouched", !elsewhere.ok && untouched?.studiesManager === false);
  }

  let checked = false;
  try {
    await prisma.$executeRaw`UPDATE "StaffMember" SET "studiesManagerSetById" = NULL WHERE id = ${member.id}`;
  } catch (error) {
    checked = String((error as Error).message).includes("StaffMember_studiesManager_set_check");
  }
  ok("the database keeps who and when together", checked);
} finally {
  await prisma.staffMember.update({
    where: { id: member.id },
    data: {
      studiesManager: member.studiesManager,
      studiesManagerSetAt: member.studiesManagerSetAt,
      studiesManagerSetById: member.studiesManagerSetById,
    },
  });
  const restored = await own();
  ok(
    "the borrowed staff member is put back",
    restored?.studiesManager === member.studiesManager &&
      restored.studiesManagerSetById === member.studiesManagerSetById,
  );
  await prisma.$disconnect();
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
