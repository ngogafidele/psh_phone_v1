/**
 * Prints the demo schools' IDs as shell assignments, for scripts/check-authz.sh.
 *
 *   KIGALI=... RWAMAGANA=... NYAMIRAMBO=...
 *
 * Also prints the two values the Definition of Done suite used to hardcode:
 * SCHOOL_COUNT, because a school created through the UI is a legitimate extra
 * card, and KIGALI_TERM, because which term "today" falls in moves with the
 * academic calendar — a literal "Term 3" was only ever right while the year
 * ran January to December.
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../lib/generated/prisma/client.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const SCHOOLS = [
  ["KIGALI", "kigali-heights-academy"],
  ["RWAMAGANA", "rwamagana-girls-school"],
  ["NYAMIRAMBO", "nyamirambo-primary-school"],
];

for (const [variable, slug] of SCHOOLS) {
  const school = await prisma.school.findUnique({
    where: { slug },
    select: { id: true },
  });

  if (!school) {
    console.error(`Missing seeded school: ${slug}. Run: npx prisma db seed`);
    process.exit(1);
  }

  console.log(`${variable}=${school.id}`);
}

console.log(`SCHOOL_COUNT=${await prisma.school.count()}`);

const kigali = await prisma.school.findUniqueOrThrow({
  where: { slug: "kigali-heights-academy" },
  select: { id: true },
});

const currentTerm = await prisma.term.findFirst({
  where: { schoolId: kigali.id, isCurrent: true },
  select: { name: true, academicYear: { select: { name: true } } },
});

if (!currentTerm) {
  console.error("Kigali Heights has no current term. Run: npx prisma db seed");
  process.exit(1);
}

console.log(`KIGALI_TERM='${currentTerm.name}'`);

// Any Kigali Heights class, for checks on a class page.
const kigaliClass = await prisma.physicalClass.findFirst({
  where: { schoolId: kigali.id },
  orderBy: { name: "asc" },
  select: { id: true },
});
console.log(`KCLS=${kigaliClass?.id ?? ""}`);
console.log(`KIGALI_YEAR='${currentTerm.academicYear.name}'`);

// A Kigali Heights student, for the discipline report: one with a record if
// any has, so the report has rows to show.
const kigaliStudent =
  (await prisma.student.findFirst({
    where: { schoolId: kigali.id, disciplineRecords: { some: {} } },
    orderBy: { name: "asc" },
    select: { id: true },
  })) ??
  (await prisma.student.findFirst({
    where: { schoolId: kigali.id },
    orderBy: { name: "asc" },
    select: { id: true },
  }));
console.log(`KSTU=${kigaliStudent?.id ?? ""}`);

// A Nyamirambo Primary class, a subject at its level and one at another
// level, for the marks pages (Kigali Heights may have no classes).
const nyamirambo = await prisma.school.findUniqueOrThrow({
  where: { slug: "nyamirambo-primary-school" },
  select: { id: true },
});
const nyamiramboClass = await prisma.physicalClass.findFirst({
  where: { schoolId: nyamirambo.id },
  orderBy: { name: "asc" },
  select: { id: true, level: true },
});
const levelSubject = nyamiramboClass
  ? await prisma.subject.findFirst({
      where: { schoolId: nyamirambo.id, level: nyamiramboClass.level, isActive: true },
      orderBy: { name: "asc" },
      select: { id: true },
    })
  : null;
const otherSubject = nyamiramboClass
  ? await prisma.subject.findFirst({
      where: { schoolId: nyamirambo.id, level: { not: nyamiramboClass.level } },
      select: { id: true },
    })
  : null;
console.log(`NCLS=${nyamiramboClass?.id ?? ""}`);
console.log(`NSUBJ=${levelSubject?.id ?? ""}`);
console.log(`NOTHERSUBJ=${otherSubject?.id ?? ""}`);

await prisma.$disconnect();
