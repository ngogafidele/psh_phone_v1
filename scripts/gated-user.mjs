/**
 * Creates or removes a throwaway account that is still on a temporary
 * password, so the HTTP suite can prove the gate actually blocks routes.
 *
 *   node scripts/gated-user.mjs create   # prints GATED_EMAIL / GATED_PASSWORD
 *   node scripts/gated-user.mjs remove
 *
 * The account is given a real school membership, so a redirect to
 * /change-password cannot be mistaken for an ordinary authorization 404.
 */

import bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../lib/generated/prisma/client.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const EMAIL = "zz-gated@example.invalid";
const PASSWORD = "Temporary-Password-123";

const mode = process.argv[2];

async function remove() {
  await prisma.user.deleteMany({ where: { email: EMAIL } });
}

if (mode === "remove") {
  await remove();
  console.log("removed");
} else if (mode === "create") {
  await remove();

  const school = await prisma.school.findUnique({
    where: { slug: "kigali-heights-academy" },
    select: { id: true },
  });

  if (!school) {
    console.error("Seed the demo schools first: npx prisma db seed");
    process.exit(1);
  }

  const user = await prisma.user.create({
    data: {
      email: EMAIL,
      name: "Gated Account",
      passwordHash: await bcrypt.hash(PASSWORD, 10),
      mustChangePassword: true,
      memberships: {
        create: { schoolId: school.id, role: "SCHOOL_ADMIN" },
      },
    },
    select: { id: true },
  });

  console.log(`GATED_EMAIL=${EMAIL}`);
  console.log(`GATED_PASSWORD=${PASSWORD}`);
  console.log(`GATED_ID=${user.id}`);
} else {
  console.error("usage: node scripts/gated-user.mjs create|remove");
  process.exit(1);
}

await prisma.$disconnect();
