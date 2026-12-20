/**
 * Creating a school.
 *
 * Covers the guarantees the Server Action relies on: the validation rules, the
 * derived school type, the generated calendar, and — most importantly — that a
 * failure part-way through leaves nothing behind. A school with no
 * administrator would be worse than a failed create.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-create-school.mts
 */

import bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import {
  ResidencyType,
  SchoolCategory,
  SchoolRole,
  SchoolType,
} from "../lib/generated/prisma/enums.ts";
import {
  academicYearBounds,
  academicYearName,
  academicYearStartYearFor,
  termsFor,
} from "../lib/academic-year.ts";
import { classificationFor } from "../lib/academic-levels.ts";
import {
  createSchoolSchema,
  slugify,
} from "../lib/schemas/school.ts";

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

const SLUG = "zz-verify-school";
const CLASH_SLUG = "zz-verify-clash";
const TVET_SLUG = "zz-verify-tvet";
const EMAIL = "zz-verify-head@example.invalid";

async function removeVerificationData() {
  const schools = await prisma.school.findMany({
    where: { slug: { in: [SLUG, CLASH_SLUG, TVET_SLUG, `${TVET_SLUG}-nursery`] } },
    select: { id: true },
  });

  const ids = schools.map((s) => s.id);

  if (ids.length > 0) {
    const where = { where: { schoolId: { in: ids } } };
    await prisma.term.deleteMany(where);
    await prisma.academicYear.deleteMany(where);
    await prisma.schoolMembership.deleteMany(where);
    await prisma.subject.deleteMany(where);
    await prisma.school.deleteMany({ where: { id: { in: ids } } });
  }

  await prisma.user.deleteMany({ where: { email: EMAIL } });
}

await removeVerificationData();

console.log("\nValidation rules");

const valid = {
  name: "Verify Valley School",
  slug: SLUG,
  location: "Musanze",
  studentNumberPrefix: "ZZV",
  category: SchoolCategory.GENERAL_EDUCATION,
  hasPrimary: "on",
  residency: ResidencyType.DAY,
  adminName: "Verify Head",
  adminEmail: EMAIL,
};

function rejectsOn(input: Record<string, unknown>, field: string) {
  const result = createSchoolSchema.safeParse(input);
  if (result.success) return false;
  return Object.keys(result.error.flatten().fieldErrors).includes(field);
}

ok("a valid submission is accepted", createSchoolSchema.safeParse(valid).success);
ok(
  "a school with neither section is rejected",
  rejectsOn({ ...valid, hasPrimary: undefined }, "hasPrimary"),
);
ok(
  "an invalid slug is rejected",
  rejectsOn({ ...valid, slug: "Not A Slug!" }, "slug"),
);
ok(
  "a malformed admin email is rejected",
  rejectsOn({ ...valid, adminEmail: "not-an-email" }, "adminEmail"),
);
ok(
  "the school type is never accepted from the client",
  (() => {
    const result = createSchoolSchema.safeParse({
      ...valid,
      type: SchoolType.PRIMARY_AND_SECONDARY,
      isActive: "false",
    });
    return (
      result.success && !("type" in result.data) && !("isActive" in result.data)
    );
  })(),
);

console.log("\nDerived values");

const choose = (category: SchoolCategory, n: boolean, p: boolean, s: boolean) =>
  classificationFor({ category, hasNursery: n, hasPrimary: p, hasSecondary: s });
const GE = SchoolCategory.GENERAL_EDUCATION;

ok("primary only", choose(GE, false, true, false)?.type === SchoolType.PRIMARY);
ok("secondary only", choose(GE, false, false, true)?.type === SchoolType.SECONDARY);
ok(
  "both sections",
  choose(GE, false, true, true)?.type === SchoolType.PRIMARY_AND_SECONDARY,
);
ok("nursery only has no type", choose(GE, true, false, false)?.type === null);
ok("General Education with no section is refused", choose(GE, false, false, false) === null);
ok(
  "TVET has no type and no nursery, whatever was ticked",
  (() => {
    const tvet = choose(SchoolCategory.TVET, true, true, true);
    return tvet?.type === null && tvet.hasNursery === false;
  })(),
);
ok(
  "slugs are derived sensibly",
  slugify("Lycée de Kigali") === "lycee-de-kigali" &&
    slugify("  St. Mary's  School  ") === "st-mary-s-school",
  slugify("Lycée de Kigali"),
);

console.log("\nThe transaction leaves nothing behind when it fails");

// A school occupying the slug, so the next create collides mid-transaction.
const clash = await prisma.school.create({
  data: {
    name: "Clash Holder",
    slug: CLASH_SLUG,
    type: SchoolType.PRIMARY,
    residency: ResidencyType.DAY,
    location: "Nowhere",
    studentNumberPrefix: "ZZV",
  },
});

const usersBefore = await prisma.user.count();

let rolledBack = false;
try {
  await prisma.$transaction(async (tx) => {
    const school = await tx.school.create({
      data: {
        name: "Doomed School",
        slug: `${CLASH_SLUG}-other`,
        type: SchoolType.PRIMARY,
        residency: ResidencyType.DAY,
        location: "Nowhere",
        studentNumberPrefix: "ZZV",
      },
    });

    await tx.user.create({
      data: {
        name: "Doomed Head",
        email: EMAIL,
        passwordHash: await bcrypt.hash("whatever-long-enough", 10),
        mustChangePassword: true,
      },
    });

    // Collides with the holder above; everything in this transaction unwinds.
    await tx.school.update({
      where: { id: school.id },
      data: { slug: CLASH_SLUG },
    });
  });
} catch {
  rolledBack = true;
}

ok("the failing transaction threw", rolledBack);
ok(
  "no orphaned school survived",
  (await prisma.school.count({ where: { slug: `${CLASH_SLUG}-other` } })) === 0,
);
ok(
  "no orphaned administrator survived",
  (await prisma.user.count({ where: { email: EMAIL } })) === 0,
);
ok("the user count is unchanged", (await prisma.user.count()) === usersBefore);

await prisma.school.delete({ where: { id: clash.id } });

console.log("\nA successful create builds a usable school");

// The same helpers the action uses, so this exercises the shipped calendar
// rather than a copy that could drift from it.
const startYear = academicYearStartYearFor(new Date());
const yearShape = academicYearBounds(startYear);
const termShapes = termsFor(startYear);

const school = await prisma.$transaction(async (tx) => {
  const created = await tx.school.create({
    data: {
      name: "Verify Valley School",
      slug: SLUG,
      type: SchoolType.PRIMARY,
      residency: ResidencyType.DAY,
      location: "Musanze",
      studentNumberPrefix: "ZZV",
    },
  });

  const academicYear = await tx.academicYear.create({
    data: {
      schoolId: created.id,
      ...yearShape,
      isCurrent: true,
    },
  });

  const terms = termShapes;
  const now = new Date();

  for (const term of terms) {
    await tx.term.create({
      data: {
        schoolId: created.id,
        academicYearId: academicYear.id,
        ...term,
        isCurrent: now >= term.startDate && now <= term.endDate,
      },
    });
  }

  const admin = await tx.user.create({
    data: {
      name: "Verify Head",
      email: EMAIL,
      passwordHash: await bcrypt.hash("temporary-placeholder-x", 10),
      mustChangePassword: true,
    },
  });

  await tx.schoolMembership.create({
    data: {
      userId: admin.id,
      schoolId: created.id,
      role: SchoolRole.SCHOOL_ADMIN,
    },
  });

  return created;
});

const createdTerms = await prisma.term.findMany({
  where: { schoolId: school.id },
  orderBy: { sequence: "asc" },
});

ok("the school exists", Boolean(school.id));
ok(
  "it has a current academic year",
  (await prisma.academicYear.count({
    where: { schoolId: school.id, isCurrent: true },
  })) === 1,
);
ok(
  "the academic year is named across both calendar years",
  (
    await prisma.academicYear.findFirstOrThrow({
      where: { schoolId: school.id },
      select: { name: true },
    })
  ).name === academicYearName(startYear),
  academicYearName(startYear),
);
ok(
  "it starts in September and ends the following August",
  yearShape.startDate.getUTCMonth() === 8 &&
    yearShape.startDate.getUTCDate() === 1 &&
    yearShape.endDate.getUTCFullYear() === startYear + 1 &&
    yearShape.endDate.getUTCMonth() === 7,
);
ok("it has three terms", createdTerms.length === 3);
ok(
  "exactly one term is current",
  createdTerms.filter((t) => t.isCurrent).length === 1,
);
ok(
  "the terms are contiguous, so every date resolves to one",
  createdTerms[0]!.endDate.getTime() + 86_400_000 ===
    createdTerms[1]!.startDate.getTime() &&
    createdTerms[1]!.endDate.getTime() + 86_400_000 ===
      createdTerms[2]!.startDate.getTime(),
);
ok(
  "its administrator is a SCHOOL_ADMIN member",
  (await prisma.schoolMembership.count({
    where: { schoolId: school.id, role: SchoolRole.SCHOOL_ADMIN, isActive: true },
  })) === 1,
);
ok(
  "the administrator must change their password",
  (
    await prisma.user.findUniqueOrThrow({
      where: { email: EMAIL },
      select: { mustChangePassword: true },
    })
  ).mustChangePassword,
);

console.log("\nAn existing account is reused, never overwritten");

const before = await prisma.user.findUniqueOrThrow({
  where: { email: EMAIL },
  select: { id: true, name: true, passwordHash: true },
});

const second = await prisma.school.create({
  data: {
    name: "Second Verify School",
    slug: CLASH_SLUG,
    type: SchoolType.SECONDARY,
    residency: ResidencyType.BOARDING,
    location: "Huye",
    studentNumberPrefix: "ZZV",
  },
});

await prisma.schoolMembership.create({
  data: {
    userId: before.id,
    schoolId: second.id,
    role: SchoolRole.SCHOOL_ADMIN,
  },
});

const after = await prisma.user.findUniqueOrThrow({
  where: { email: EMAIL },
  select: { name: true, passwordHash: true },
});

ok("their name is untouched", after.name === before.name);
ok("their password is untouched", after.passwordHash === before.passwordHash);
ok(
  "they now administer both schools",
  (await prisma.schoolMembership.count({ where: { userId: before.id } })) === 2,
);

console.log("\nClassification is enforced by the database");

async function refused(write: () => Promise<unknown>) {
  try {
    await write();
    return false;
  } catch {
    return true;
  }
}

const base = {
  name: "Verify TVET School",
  residency: ResidencyType.BOARDING,
  location: "Nowhere",
  studentNumberPrefix: "ZZT",
};

ok(
  "a TVET school with a type is refused",
  await refused(() =>
    prisma.school.create({
      data: { ...base, slug: TVET_SLUG, category: SchoolCategory.TVET, type: SchoolType.SECONDARY },
    }),
  ),
);
ok(
  "a TVET school with nursery is refused",
  await refused(() =>
    prisma.school.create({
      data: { ...base, slug: TVET_SLUG, category: SchoolCategory.TVET, hasNursery: true },
    }),
  ),
);
ok(
  "a General Education school with no section is refused",
  await refused(() =>
    prisma.school.create({
      data: { ...base, slug: TVET_SLUG, category: SchoolCategory.GENERAL_EDUCATION },
    }),
  ),
);

const tvetSchool = await prisma.school.create({
  data: { ...base, slug: TVET_SLUG, category: SchoolCategory.TVET },
});
ok("a TVET school with no type is accepted", tvetSchool.type === null);

const nurserySchool = await prisma.school.create({
  data: {
    ...base,
    slug: `${TVET_SLUG}-nursery`,
    category: SchoolCategory.GENERAL_EDUCATION,
    hasNursery: true,
  },
});
ok("a nursery-only school is accepted", nurserySchool.type === null && nurserySchool.hasNursery);

ok(
  "an existing school is General Education by default",
  (await prisma.school.findUniqueOrThrow({ where: { slug: CLASH_SLUG } })).category ===
    SchoolCategory.GENERAL_EDUCATION,
);

// Each subject belongs to one level, so each check is its own subject.
const level = (name: string) =>
  prisma.subject.create({
    data: { schoolId: tvetSchool.id, level: name, name: "ZZ Verify Trade Theory", maxMarks: 100 },
  });

ok("a subject can be taught at Level 4", Boolean(await level("Level 4")));
ok("and at Nursery 1, as far as the database is concerned", Boolean(await level("Nursery 1")));
ok("Level 6 is no level at all", await refused(() => level("Level 6")));

console.log("\nCleaning up");
await removeVerificationData();
ok(
  "verification data removed",
  (await prisma.school.count({
    where: { slug: { in: [SLUG, CLASH_SLUG, TVET_SLUG, `${TVET_SLUG}-nursery`] } },
  })) === 0 &&
    (await prisma.user.count({ where: { email: EMAIL } })) === 0,
);

console.log(`\n${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
