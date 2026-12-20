/**
 * Discipline managers (2026-12-16), against the real database.
 *
 * Runs `setDisciplineManager` (lib/discipline-manager.ts), the very write
 * `setDisciplineManagerAction` makes, on a staff member already in the
 * database, and reads them back as `findOwnStaffMember` does for
 * `managesDiscipline`: switching on and off with who and when recorded, the
 * violations list following it, a matron or patron not a manager by position,
 * another school's record refused, and the CHECK that keeps who and when
 * together.
 *
 * It borrows an existing staff member in post and puts their values back on
 * exit, whatever happens, retrying on the pooled endpoint's timeouts.
 *
 *   node prisma/verify-discipline-manager.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { setDisciplineManager } from "../lib/discipline-manager.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { SchoolRole, StaffPosition, StaffStatus } from "../lib/generated/prisma/enums.ts";
import { managesDiscipline, managesViolations } from "../lib/staff.ts";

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

async function withRetry<T>(work: () => Promise<T>, tries = 4): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
}

console.log("The rule");
ok("an administrator manages Discipline", managesDiscipline(SchoolRole.SCHOOL_ADMIN, null));
ok("a System Monitor manages Discipline", managesDiscipline("SYSTEM_MONITOR", null));
ok("staff with no staff record do not", !managesDiscipline(SchoolRole.STAFF, null));
ok(
  "a matron in post is not a Discipline manager by position",
  !managesDiscipline(SchoolRole.STAFF, { status: StaffStatus.ACTIVE, disciplineManager: false }),
);
ok(
  "but still manages the violations list",
  managesViolations(SchoolRole.STAFF, {
    position: StaffPosition.MATRON,
    status: StaffStatus.ACTIVE,
    disciplineManager: false,
  }),
);
ok(
  "a teacher made a Discipline manager manages the violations list too",
  managesViolations(SchoolRole.STAFF, {
    position: StaffPosition.TEACHER,
    status: StaffStatus.ACTIVE,
    disciplineManager: true,
  }),
);
ok(
  "on leave still counts",
  managesDiscipline(SchoolRole.STAFF, { status: StaffStatus.ON_LEAVE, disciplineManager: true }),
);

const member = await prisma.staffMember.findFirst({
  where: {
    deletedAt: null,
    position: StaffPosition.TEACHER,
    status: StaffStatus.ACTIVE,
    disciplineManager: false,
  },
  select: {
    id: true,
    schoolId: true,
    disciplineManager: true,
    disciplineManagerSetAt: true,
    disciplineManagerSetById: true,
  },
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
      disciplineManager: true,
      disciplineManagerSetAt: true,
      disciplineManagerSetById: true,
    },
  });

try {
  console.log("Switching on");
  ok(
    "a teacher does not manage Discipline to begin with",
    !managesDiscipline(SchoolRole.STAFF, await own()),
  );
  const on = await setDisciplineManager(prisma, {
    schoolId: member.schoolId,
    staffMemberId: member.id,
    actorId: actor.id,
    on: true,
  });
  const afterOn = await own();
  ok("switching on succeeds", on.ok);
  ok("the flag is on", afterOn?.disciplineManager === true);
  ok(
    "who and when are recorded",
    afterOn?.disciplineManagerSetById === actor.id && afterOn.disciplineManagerSetAt !== null,
  );
  ok("the teacher now manages Discipline", managesDiscipline(SchoolRole.STAFF, afterOn));
  ok("and the violations list", managesViolations(SchoolRole.STAFF, afterOn));
  ok(
    "not while suspended",
    !managesDiscipline(SchoolRole.STAFF, afterOn && { ...afterOn, status: StaffStatus.SUSPENDED }),
  );

  const again = await setDisciplineManager(prisma, {
    schoolId: member.schoolId,
    staffMemberId: member.id,
    actorId: actor.id,
    on: true,
  });
  const afterAgain = await own();
  ok(
    "switching on again changes nothing",
    again.ok &&
      afterAgain?.disciplineManagerSetAt?.getTime() === afterOn?.disciplineManagerSetAt?.getTime(),
  );

  console.log("Switching off");
  const off = await setDisciplineManager(prisma, {
    schoolId: member.schoolId,
    staffMemberId: member.id,
    actorId: actor.id,
    on: false,
  });
  const afterOff = await own();
  ok("switching off succeeds", off.ok);
  ok(
    "the flag is off, and who stopped it is kept",
    afterOff?.disciplineManager === false && afterOff.disciplineManagerSetById === actor.id,
  );
  ok("the teacher no longer manages Discipline", !managesDiscipline(SchoolRole.STAFF, afterOff));
  ok("nor the violations list", !managesViolations(SchoolRole.STAFF, afterOff));

  console.log("Refusals");
  if (otherSchool) {
    const elsewhere = await setDisciplineManager(prisma, {
      schoolId: otherSchool.id,
      staffMemberId: member.id,
      actorId: actor.id,
      on: true,
    });
    const untouched = await own();
    ok(
      "another school's staff member is refused and untouched",
      !elsewhere.ok && untouched?.disciplineManager === false,
    );
  } else {
    console.log("  SKIP  only one school in the database");
  }

  let checked = false;
  try {
    await prisma.$executeRaw`UPDATE "StaffMember" SET "disciplineManagerSetById" = NULL WHERE id = ${member.id}`;
  } catch (error) {
    checked = String((error as Error).message).includes("StaffMember_disciplineManager_set_check");
  }
  ok("the database keeps who and when together", checked);
} finally {
  await withRetry(() =>
    prisma.staffMember.update({
      where: { id: member.id },
      data: {
        disciplineManager: member.disciplineManager,
        disciplineManagerSetAt: member.disciplineManagerSetAt,
        disciplineManagerSetById: member.disciplineManagerSetById,
      },
    }),
  );
  const restored = await withRetry(own);
  ok(
    "the borrowed staff member is put back",
    restored?.disciplineManager === member.disciplineManager &&
      restored.disciplineManagerSetById === member.disciplineManagerSetById,
  );
  await prisma.$disconnect();
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
