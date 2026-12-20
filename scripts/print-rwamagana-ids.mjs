/**
 * Prints one class ID and one student ID belonging to Rwamagana Girls School,
 * as shell assignments. Used by the cross-school access checks: a Kigali
 * administrator must not be able to reach either of them.
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../lib/generated/prisma/client.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const school = await prisma.school.findUnique({
  where: { slug: "rwamagana-girls-school" },
  select: { id: true },
});

if (!school) {
  console.error("Rwamagana Girls School is missing. Run: npx prisma db seed");
  process.exit(1);
}

const [physicalClass, student, term] = await Promise.all([
  prisma.physicalClass.findFirst({
    where: { schoolId: school.id },
    select: { id: true },
  }),
  prisma.student.findFirst({
    where: { schoolId: school.id },
    select: { id: true },
  }),
  prisma.term.findFirst({
    where: { schoolId: school.id },
    select: { id: true },
  }),
]);

console.log(`RCLS=${physicalClass?.id ?? ""}`);
console.log(`RSTU=${student?.id ?? ""}`);
// For the discipline report: another school's term inside one's own URL.
console.log(`RTERM=${term?.id ?? ""}`);

await prisma.$disconnect();
