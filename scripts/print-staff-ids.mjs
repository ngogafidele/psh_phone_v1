/**
 * Prints staff IDs used by the access checks, as shell assignments:
 *
 *   KSTAFF  — a Kigali Heights staff member
 *   RSTAFF  — a Rwamagana Girls staff member (must be unreachable from Kigali)
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../lib/generated/prisma/client.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const wanted = [
  ["KSTAFF", "kigali-heights-academy"],
  ["RSTAFF", "rwamagana-girls-school"],
];

for (const [variable, slug] of wanted) {
  const member = await prisma.staffMember.findFirst({
    where: { school: { slug } },
    orderBy: { staffNumber: "asc" },
    select: { id: true },
  });

  if (!member) {
    console.error(`No staff seeded for ${slug}. Run: npx prisma db seed`);
    process.exit(1);
  }

  console.log(`${variable}=${member.id}`);
}

await prisma.$disconnect();
