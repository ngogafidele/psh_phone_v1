/**
 * Adds starter subjects to every school, at every level it teaches.
 *
 * Run with:
 *   node scripts/seed-subjects.mts            # add them
 *   node scripts/seed-subjects.mts --dry-run  # only say what would be added
 *
 * Only adds. A level that already has a subject with the same name or code
 * keeps its own (skipped by the unique indexes), so this is safe to run again,
 * and nothing a school has entered is changed or removed. Unlike
 * `npx prisma db seed`, it does not recreate the demo schools.
 *
 * Where the names come from:
 *   - Primary and Senior: documents/REB-Subjects-by-Class.docx, as written
 *     there (it notes the lists may be incomplete; S4-S6 are options, not
 *     what every student takes).
 *   - Nursery and TVET: not in either document. Nursery uses common
 *     pre-primary learning areas; TVET uses general subjects taught across
 *     trades, since the app records no trades and RTB's modules belong to one.
 *
 * Each maximum is per term, CAT and exam together: its weight on the report
 * card (see documents/Sample-Report-Card.pdf). They are starting values for a
 * school to change.
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { levelsForSchool } from "../lib/academic-levels.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

const dryRun = process.argv.includes("--dry-run");

type Plan = { name: string; code: string; maxMarks: number };

const NURSERY: Plan[] = [
  { name: "Literacy", code: "LIT", maxMarks: 100 },
  { name: "Numeracy", code: "NUM", maxMarks: 100 },
  { name: "Discovery of the World", code: "DOW", maxMarks: 60 },
  { name: "Creative Arts", code: "ART", maxMarks: 40 },
  { name: "Physical Development", code: "PHD", maxMarks: 40 },
  { name: "Social and Emotional Development", code: "SED", maxMarks: 40 },
];

const PRIMARY_LOWER: Plan[] = [
  { name: "Mathematics", code: "MATH", maxMarks: 100 },
  { name: "English", code: "ENG", maxMarks: 100 },
  { name: "Kinyarwanda", code: "KIN", maxMarks: 80 },
  { name: "Science and Elementary Technology", code: "SET", maxMarks: 100 },
  { name: "Social and Religious Studies", code: "SRS", maxMarks: 80 },
  { name: "French", code: "FRE", maxMarks: 60 },
  { name: "Creative Arts: Music and Fine Arts", code: "ART", maxMarks: 40 },
  { name: "Physical Education", code: "PE", maxMarks: 40 },
];

// P4-P6 name two subjects differently from P1-P3, as the REB list does.
const PRIMARY_UPPER: Plan[] = PRIMARY_LOWER.map((plan) =>
  plan.code === "ART" ? { ...plan, name: "Creative Arts" } : plan,
);
const PRIMARY_6: Plan[] = PRIMARY_UPPER.map((plan) =>
  plan.code === "PE" ? { ...plan, name: "Physical Education and Sports" } : plan,
);

const O_LEVEL_CORE: Plan[] = [
  { name: "Mathematics", code: "MATH", maxMarks: 100 },
  { name: "English", code: "ENG", maxMarks: 100 },
  { name: "Kinyarwanda", code: "KIN", maxMarks: 80 },
  { name: "French", code: "FRE", maxMarks: 60 },
  { name: "Physics", code: "PHY", maxMarks: 80 },
  { name: "Chemistry", code: "CHEM", maxMarks: 80 },
  { name: "Biology and Health Sciences", code: "BIO", maxMarks: 80 },
  { name: "ICT", code: "ICT", maxMarks: 60 },
  { name: "History and Citizenship", code: "HIST", maxMarks: 60 },
  { name: "Geography and Environment", code: "GEO", maxMarks: 60 },
  { name: "Entrepreneurship", code: "ENT", maxMarks: 60 },
  { name: "Kiswahili", code: "KISW", maxMarks: 40 },
  { name: "Literature in English", code: "LIT", maxMarks: 40 },
  { name: "Religion and Ethics", code: "REL", maxMarks: 40 },
];

const S2_EXTRA: Plan[] = [
  { name: "Music Dance and Drama", code: "MDD", maxMarks: 40 },
  { name: "Fine arts and Crafts", code: "FAC", maxMarks: 40 },
];

const S1_EXTRA: Plan[] = [
  ...S2_EXTRA,
  { name: "Home Sciences", code: "HSC", maxMarks: 40 },
  { name: "Physical Education and Sports", code: "PES", maxMarks: 40 },
  { name: "Agriculture", code: "AGR", maxMarks: 60 },
];

// A-level: subjects of a combination are out of 100, subsidiary and general
// ones less.
const A_LEVEL = {
  kinyarwanda: { name: "Kinyarwanda", code: "KIN", maxMarks: 60 },
  english: { name: "English", code: "ENG", maxMarks: 60 },
  french: { name: "French", code: "FRE", maxMarks: 60 },
  advancedMaths: { name: "Advanced Mathematics", code: "AMATH", maxMarks: 100 },
  mathematics: { name: "Mathematics", code: "MATH", maxMarks: 100 },
  physics: { name: "Physics", code: "PHY", maxMarks: 100 },
  chemistry: { name: "Chemistry", code: "CHEM", maxMarks: 100 },
  biology: { name: "Biology", code: "BIO", maxMarks: 100 },
  ict: { name: "ICT", code: "ICT", maxMarks: 60 },
  entrepreneurship: { name: "Entrepreneurship", code: "ENT", maxMarks: 60 },
  literature: { name: "Literature in English", code: "LIT", maxMarks: 100 },
  geography: { name: "Geography", code: "GEO", maxMarks: 100 },
  subsidiaryMaths: { name: "Subsidiary Mathematics", code: "SMATH", maxMarks: 60 },
  economics: { name: "Economics", code: "ECON", maxMarks: 100 },
  computerScience: { name: "Computer Science", code: "CSC", maxMarks: 100 },
  history: { name: "History", code: "HIST", maxMarks: 100 },
  accounting: { name: "Accounting", code: "ACC", maxMarks: 100 },
  psychology: { name: "Psychology", code: "PSY", maxMarks: 100 },
  kiswahili: { name: "Kiswahili", code: "KISW", maxMarks: 60 },
  pe: { name: "Physical Education and sports", code: "PES", maxMarks: 40 },
  gscs: { name: "General Studies and Communication Skills", code: "GSCS", maxMarks: 60 },
} satisfies Record<string, Plan>;

const A = A_LEVEL;
const S4: Plan[] = [
  A.kinyarwanda, A.english, A.advancedMaths, A.french, A.physics, A.chemistry, A.ict,
  A.entrepreneurship, A.literature, A.biology, A.geography, A.subsidiaryMaths,
  A.economics, A.computerScience, A.history, A.accounting, A.psychology,
];
const S5: Plan[] = [
  A.kinyarwanda, A.english, A.advancedMaths, A.french, A.physics, A.chemistry, A.ict,
  A.entrepreneurship, A.literature, A.pe, A.biology, A.subsidiaryMaths, A.economics,
  A.computerScience, A.kiswahili, A.psychology, A.gscs,
];
const S6: Plan[] = [
  A.kinyarwanda, A.english, A.mathematics, A.french, A.physics, A.chemistry, A.ict,
  A.entrepreneurship, A.kiswahili, A.literature, A.gscs, A.biology, A.geography,
  A.subsidiaryMaths, A.economics, A.computerScience, A.history,
];

const TVET: Plan[] = [
  { name: "English", code: "ENG", maxMarks: 60 },
  { name: "French", code: "FRE", maxMarks: 40 },
  { name: "Kinyarwanda", code: "KIN", maxMarks: 40 },
  { name: "Applied Mathematics", code: "MATH", maxMarks: 80 },
  { name: "Applied Physics", code: "PHY", maxMarks: 60 },
  { name: "Entrepreneurship", code: "ENT", maxMarks: 60 },
  { name: "Computer Literacy", code: "ICT", maxMarks: 60 },
  { name: "Occupational Health and Safety", code: "OHS", maxMarks: 40 },
];

const BY_LEVEL: Record<string, Plan[]> = {
  "Nursery 1": NURSERY,
  "Nursery 2": NURSERY,
  "Nursery 3": NURSERY,
  "Primary 1": PRIMARY_LOWER,
  "Primary 2": PRIMARY_LOWER,
  "Primary 3": PRIMARY_LOWER,
  "Primary 4": PRIMARY_UPPER,
  "Primary 5": PRIMARY_UPPER,
  "Primary 6": PRIMARY_6,
  "Senior 1": [...O_LEVEL_CORE, ...S1_EXTRA],
  "Senior 2": [...O_LEVEL_CORE, ...S2_EXTRA],
  "Senior 3": O_LEVEL_CORE,
  "Senior 4": S4,
  "Senior 5": S5,
  "Senior 6": S6,
  "Level 3": TVET,
  "Level 4": TVET,
  "Level 5": TVET,
};

/** The pooled database times out now and then; try a write a few times. */
async function withRetry<T>(label: string, run: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (attempt >= 5) throw error;
      console.log(`  ${label}: attempt ${attempt} failed (${(error as Error).message.slice(0, 80)}), retrying`);
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    }
  }
}

try {
  const schools = await withRetry("schools", () =>
    prisma.school.findMany({
      select: { id: true, name: true, category: true, type: true, hasNursery: true },
      orderBy: { name: "asc" },
    }),
  );

  let added = 0;

  for (const school of schools) {
    const levels = levelsForSchool(school);
    const rows = levels.flatMap((level) =>
      (BY_LEVEL[level] ?? []).map((plan) => ({ schoolId: school.id, level, ...plan })),
    );

    const before = await withRetry(school.name, () =>
      prisma.subject.count({ where: { schoolId: school.id } }),
    );

    if (dryRun) {
      console.log(`${school.name}: would offer ${rows.length} subjects across ${levels.join(", ")} (has ${before})`);
      continue;
    }

    const { count } = await withRetry(school.name, () =>
      prisma.subject.createMany({ data: rows, skipDuplicates: true }),
    );
    added += count;
    console.log(
      `${school.name}: added ${count} of ${rows.length} across ${levels.length} levels` +
        (count < rows.length ? ` (${rows.length - count} already there)` : ""),
    );
  }

  if (!dryRun) {
    console.log(`\nAdded ${added} subjects to ${schools.length} schools.`);
  }
} finally {
  await prisma.$disconnect();
}
