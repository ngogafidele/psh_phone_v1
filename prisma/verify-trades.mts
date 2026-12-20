/**
 * Data-layer checks for TVET trades and modules (2026-12-09, migration
 * 20261209120000_tvet_trades_and_modules).
 *
 * On schools of their own: a trade is the school's (composite key), and a
 * class or module cannot name another school's; the copy of the school id
 * cannot drift; only TVET levels have trades, kinds or credits; a
 * complementary module has no trade; a module's weight is its credits x 10;
 * names and codes are unique within a level and trade, "no trade" counting as
 * one trade (NULLS NOT DISTINCT), so General Education subjects are exactly as
 * unique as before; a level takes its trade's modules and the shared ones,
 * never another trade's (`classModulesWhere`, the code the app runs);
 * a shared module may have a teacher of its own in each trade (2026-12-15,
 * migration 20261215120000_trade_teachers);
 * switching a trade off keeps it on its levels and modules; leaving TVET
 * deletes the school's trades.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-trades.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import {
  ModuleKind,
  ResidencyType,
  SchoolCategory,
  SchoolType,
} from "../lib/generated/prisma/enums.ts";
import { classModulesWhere, classTeachersWhere, teacherForTrade } from "../lib/modules.ts";
import { impactKey, reclassifySchool } from "../lib/reclassify.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-trades";
const OTHER_SLUG = "zz-verify-trades-other";
const NAME = "ZZ Verify Trades School";
const USER_EMAIL = "zz-verify-trades@example.test";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

/** True when the promise is refused by the database. */
async function refused(promise: Promise<unknown>) {
  try {
    await promise;
    return false;
  } catch {
    return true;
  }
}

async function removeVerificationData() {
  for (let attempt = 1; ; attempt++) {
    try {
      for (const slug of [SLUG, OTHER_SLUG]) {
        const school = await prisma.school.findUnique({ where: { slug }, select: { id: true } });
        if (school) {
          const where = { where: { schoolId: school.id } };
          await prisma.subjectTeacher.deleteMany(where);
          await prisma.physicalClass.deleteMany(where);
          await prisma.subject.deleteMany(where);
          await prisma.trade.deleteMany(where);
          await prisma.academicYear.deleteMany(where);
          await prisma.school.delete({ where: { id: school.id } });
        }
      }
      await prisma.user.deleteMany({ where: { email: USER_EMAIL } });
      return;
    } catch (error) {
      if (attempt >= 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
}

await removeVerificationData();

const tvet = { category: SchoolCategory.TVET, type: null, hasNursery: false };
const schoolData = (name: string, slug: string, prefix: string) => ({
  name,
  slug,
  ...tvet,
  residency: ResidencyType.DAY,
  location: "Nowhere",
  studentNumberPrefix: prefix,
});

const school = await prisma.school.create({ data: schoolData(NAME, SLUG, "ZZT") });
const other = await prisma.school.create({
  data: schoolData("ZZ Verify Trades Other", OTHER_SLUG, "ZZU"),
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

const swd = await prisma.trade.create({
  data: { schoolId: school.id, name: "Software Development", sector: "ICT and Multimedia", code: "SWD" },
});
const elt = await prisma.trade.create({
  data: { schoolId: school.id, name: "Electrical Technology", sector: "Energy" },
});
const othersTrade = await prisma.trade.create({
  data: { schoolId: other.id, name: "Software Development", sector: "ICT and Multimedia", code: "SWD" },
});

console.log("\nTrades");
ok("two schools may each have a trade of the same name and code", othersTrade.id !== swd.id);
ok(
  "a school cannot have two trades of one name",
  await refused(prisma.trade.create({ data: { schoolId: school.id, name: "Software Development", sector: "X" } })),
);
ok(
  "nor two of one code",
  await refused(prisma.trade.create({ data: { schoolId: school.id, name: "Another", sector: "X", code: "SWD" } })),
);
ok(
  "many trades may have no code",
  (await prisma.trade.create({ data: { schoolId: school.id, name: "Masonry", sector: "Construction" } })).code === null,
);

console.log("\nLevels (classes) and their trade");
const classOf = (name: string, level: string, tradeId: string | null) =>
  prisma.physicalClass.create({
    data: {
      schoolId: school.id,
      academicYearId: year.id,
      name,
      level,
      capacity: 40,
      tradeId,
      tradeSchoolId: tradeId ? school.id : null,
    },
  });
const l4swd = await classOf("ZZ L4 SWD", "Level 4", swd.id);
const l4elt = await classOf("ZZ L4 ELT", "Level 4", elt.id);
const l4none = await classOf("ZZ L4", "Level 4", null);
ok("a level may have a trade, or none", l4swd.tradeId === swd.id && l4none.tradeId === null);
ok(
  "a level cannot name another school's trade",
  await refused(
    prisma.physicalClass.create({
      data: {
        schoolId: school.id,
        academicYearId: year.id,
        name: "ZZ bad",
        level: "Level 4",
        capacity: 40,
        tradeId: othersTrade.id,
        tradeSchoolId: school.id,
      },
    }),
  ),
);
ok(
  "nor carry another school's id as the copy",
  await refused(
    prisma.physicalClass.create({
      data: {
        schoolId: school.id,
        academicYearId: year.id,
        name: "ZZ bad 2",
        level: "Level 4",
        capacity: 40,
        tradeId: othersTrade.id,
        tradeSchoolId: other.id,
      },
    }),
  ),
);
ok(
  "a trade needs its school copy, and the copy needs a trade",
  (await refused(prisma.$executeRaw`UPDATE "PhysicalClass" SET "tradeSchoolId" = NULL WHERE "id" = ${l4swd.id}`)) &&
    (await refused(prisma.$executeRaw`UPDATE "PhysicalClass" SET "tradeSchoolId" = ${school.id} WHERE "id" = ${l4none.id}`)),
);
ok(
  "only a TVET level has a trade",
  await refused(classOf("ZZ S2", "Senior 2", swd.id)),
);

console.log("\nModules");
const moduleOf = (data: {
  level?: string;
  name: string;
  code?: string;
  tradeId?: string | null;
  kind?: ModuleKind | null;
  credits?: number | null;
  maxMarks?: number;
}) =>
  prisma.subject.create({
    data: {
      schoolId: school.id,
      level: data.level ?? "Level 4",
      name: data.name,
      code: data.code ?? null,
      tradeId: data.tradeId ?? null,
      tradeSchoolId: data.tradeId ? school.id : null,
      kind: data.kind ?? null,
      credits: data.credits ?? null,
      maxMarks: data.maxMarks ?? (data.credits ? data.credits * 10 : 100),
    },
  });

const english = await moduleOf({ name: "English", code: "CCMEN401", kind: ModuleKind.COMPLEMENTARY, credits: 3 });
const swdWeb = await moduleOf({ name: "Develop a website", code: "SWDWD401", tradeId: swd.id, kind: ModuleKind.SPECIFIC, credits: 10 });
const eltWiring = await moduleOf({ name: "Install wiring", code: "ELTIW401", tradeId: elt.id, kind: ModuleKind.SPECIFIC, credits: 8 });
const swdMaths = await moduleOf({ name: "Mathematics", tradeId: swd.id, kind: ModuleKind.GENERAL, credits: 5 });
ok("a module's weight is its credits x 10", swdWeb.maxMarks === 100 && english.maxMarks === 30);
ok(
  "a weight other than credits x 10 is refused",
  await refused(moduleOf({ name: "Wrong weight", kind: ModuleKind.GENERAL, credits: 5, maxMarks: 60 })),
);
ok(
  "credits stay within 1-100",
  await refused(moduleOf({ name: "Zero", kind: ModuleKind.GENERAL, credits: 0, maxMarks: 10 })),
);
ok(
  "a complementary module has no trade",
  await refused(moduleOf({ name: "French", tradeId: swd.id, kind: ModuleKind.COMPLEMENTARY, credits: 3 })),
);
ok(
  "a module cannot name another school's trade",
  await refused(
    prisma.subject.create({
      data: {
        schoolId: school.id,
        level: "Level 4",
        name: "Foreign",
        maxMarks: 100,
        tradeId: othersTrade.id,
        tradeSchoolId: school.id,
      },
    }),
  ),
);
ok(
  "only TVET levels have a trade, kind or credits",
  (await refused(moduleOf({ level: "Senior 2", name: "Kinded", kind: ModuleKind.GENERAL }))) &&
    (await refused(moduleOf({ level: "Senior 2", name: "Credited", credits: 10 }))) &&
    (await refused(moduleOf({ level: "Senior 2", name: "Traded", tradeId: swd.id }))),
);

console.log("\nNames and codes are unique within a level and trade");
ok(
  "two trades may each have a module of one name",
  (await moduleOf({ name: "Mathematics", tradeId: elt.id, kind: ModuleKind.GENERAL, credits: 5 })).id !== swdMaths.id,
);
ok(
  "and of one code",
  (await moduleOf({ name: "Website B", code: "SWDWD401", tradeId: elt.id, kind: ModuleKind.SPECIFIC, credits: 10 })).id !==
    swdWeb.id,
);
ok(
  "one trade cannot have two of one name",
  await refused(moduleOf({ name: "Mathematics", tradeId: swd.id, kind: ModuleKind.GENERAL, credits: 5 })),
);
ok(
  "nor two of one code",
  await refused(moduleOf({ name: "Website C", code: "SWDWD401", tradeId: swd.id, kind: ModuleKind.SPECIFIC, credits: 10 })),
);
ok(
  "two shared modules cannot share a name (NULLS NOT DISTINCT)",
  await refused(moduleOf({ name: "English", kind: ModuleKind.COMPLEMENTARY, credits: 3 })),
);
ok(
  "nor a code",
  await refused(moduleOf({ name: "English B", code: "CCMEN401", kind: ModuleKind.COMPLEMENTARY, credits: 3 })),
);
ok(
  "many modules may have no code",
  (await moduleOf({ name: "No code A", kind: ModuleKind.GENERAL, credits: 2 })).code === null &&
    (await moduleOf({ name: "No code B", kind: ModuleKind.GENERAL, credits: 2 })).code === null,
);
ok(
  "General Education is as before: two subjects of one name in a level collide",
  (await moduleOf({ level: "Senior 2", name: "Physics" })).id !== "" &&
    (await refused(moduleOf({ level: "Senior 2", name: "Physics" }))),
);
ok(
  "and the same name at two levels does not",
  (await moduleOf({ level: "Senior 3", name: "Physics" })).level === "Senior 3",
);

console.log("\nWhich modules a level takes (classModulesWhere)");
const takes = async (physicalClass: { level: string; tradeId: string | null }) =>
  new Set(
    (await prisma.subject.findMany({ where: classModulesWhere(school.id, physicalClass), select: { id: true } })).map(
      (row) => row.id,
    ),
  );
const swdTakes = await takes(l4swd);
const eltTakes = await takes(l4elt);
const noneTakes = await takes(l4none);
ok("a level takes the shared modules", swdTakes.has(english.id) && eltTakes.has(english.id) && noneTakes.has(english.id));
ok("and its own trade's", swdTakes.has(swdWeb.id) && swdTakes.has(swdMaths.id) && eltTakes.has(eltWiring.id));
ok("never another trade's", !swdTakes.has(eltWiring.id) && !eltTakes.has(swdWeb.id));
ok("a level with no trade takes only the shared ones", !noneTakes.has(swdWeb.id) && !noneTakes.has(eltWiring.id));
ok(
  "nor another level's modules",
  (await prisma.subject.count({ where: { AND: [classModulesWhere(school.id, l4swd), { level: { not: "Level 4" } }] } })) === 0,
);
ok(
  "nor another school's",
  (await prisma.subject.count({ where: { AND: [classModulesWhere(school.id, l4swd), { schoolId: { not: school.id } }] } })) === 0,
);

console.log("\nA shared module's teachers by trade");
const user = await prisma.user.create({
  data: { email: USER_EMAIL, name: "ZZ Verify DOS", passwordHash: "unusable" },
});
const trainer = (number: string) =>
  prisma.staffMember.create({
    data: {
      schoolId: school.id,
      staffNumber: number,
      name: `ZZ Trainer ${number}`,
      gender: "FEMALE",
      position: "TEACHER",
      employmentType: "FULL_TIME",
      hireDate: new Date("2020-01-01T00:00:00Z"),
    },
  });
const everyTrade = await trainer("ZZT-STF-0001");
const ofSwd = await trainer("ZZT-STF-0002");
const teaches = (staffMemberId: string, tradeId: string | null, tradeSchoolId = tradeId ? school.id : null) =>
  prisma.subjectTeacher.create({
    data: {
      schoolId: school.id,
      subjectId: english.id,
      staffMemberId,
      academicYearId: year.id,
      tradeId,
      tradeSchoolId,
      assignedById: user.id,
    },
  });
await teaches(everyTrade.id, null);
await teaches(ofSwd.id, swd.id);
const teacherOf = async (physicalClass: { tradeId: string | null }) =>
  teacherForTrade(
    await prisma.subjectTeacher.findMany({
      where: { subjectId: english.id, academicYearId: year.id, isActive: true, ...classTeachersWhere(physicalClass) },
    }),
    physicalClass.tradeId,
  )?.staffMemberId;
ok("a trade's levels have its own teacher", (await teacherOf(l4swd)) === ofSwd.id);
ok("another trade's have the module's", (await teacherOf(l4elt)) === everyTrade.id);
ok("and so does a level with no trade", (await teacherOf(l4none)) === everyTrade.id);
ok("a second current teacher for the trade is refused", await refused(teaches(everyTrade.id, swd.id)));
ok("and a second for every trade", await refused(teaches(ofSwd.id, null)));
ok("another school's trade is refused", await refused(teaches(ofSwd.id, othersTrade.id)));
ok("even with that school's own copy", await refused(teaches(ofSwd.id, othersTrade.id, other.id)));
ok("a trade without the copy of the school is refused", await refused(teaches(ofSwd.id, elt.id, null)));
// As setSubjectTeacher does: end, then record.
await prisma.subjectTeacher.updateMany({
  where: { schoolId: school.id, subjectId: english.id, academicYearId: year.id, tradeId: swd.id, isActive: true },
  data: { isActive: false, endedAt: new Date() },
});
ok("once the trade's is ended, the module's teacher has it again", (await teacherOf(l4swd)) === everyTrade.id);
ok("and a new one can be recorded, the old kept", !(await refused(teaches(ofSwd.id, swd.id))) &&
  (await prisma.subjectTeacher.count({ where: { subjectId: english.id, tradeId: swd.id } })) === 2);

console.log("\nSwitching a trade off");
await prisma.trade.update({ where: { id: swd.id }, data: { isActive: false } });
ok(
  "keeps it on its levels and modules",
  (await prisma.physicalClass.findUniqueOrThrow({ where: { id: l4swd.id } })).tradeId === swd.id &&
    (await prisma.subject.findUniqueOrThrow({ where: { id: swdWeb.id } })).tradeId === swd.id,
);

console.log("\nLeaving TVET");
const asked = await reclassifySchool(prisma, {
  schoolId: school.id,
  classification: { category: SchoolCategory.GENERAL_EDUCATION, type: SchoolType.SECONDARY, hasNursery: false },
});
const tradeCount = await prisma.trade.count({ where: { schoolId: school.id } });
ok(
  "asks first, counting the trades",
  !asked.ok && asked.reason === "confirm" && asked.impact.trades === tradeCount && tradeCount === 3,
  JSON.stringify(!asked.ok && asked.reason === "confirm" ? asked.impact : asked),
);
const left = await reclassifySchool(prisma, {
  schoolId: school.id,
  classification: { category: SchoolCategory.GENERAL_EDUCATION, type: SchoolType.SECONDARY, hasNursery: false },
  confirmName: NAME,
  confirmedImpact: !asked.ok && asked.reason === "confirm" ? impactKey(asked.impact) : "",
});
ok("once confirmed, the school's trades are gone", left.ok && (await prisma.trade.count({ where: { schoolId: school.id } })) === 0);
ok("with its TVET levels and modules", (await prisma.physicalClass.count({ where: { schoolId: school.id } })) === 0 &&
  (await prisma.subject.count({ where: { schoolId: school.id, level: { startsWith: "Level" } } })) === 0);
ok("another school's trade is untouched", (await prisma.trade.count({ where: { id: othersTrade.id } })) === 1);

console.log("\nCleaning up");
await removeVerificationData();
ok(
  "verification data removed",
  (await prisma.school.count({ where: { slug: { in: [SLUG, OTHER_SLUG] } } })) === 0,
);

console.log(`\n${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
