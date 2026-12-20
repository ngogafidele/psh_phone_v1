/**
 * Creates a System Monitor account on a database that has none — the first
 * sign-in for a fresh production install, where the demo seed must not run.
 *
 * The password is temporary: it is printed once and the account is sent to
 * /change-password on first sign-in, the same as every other issued login.
 *
 * Run with:
 *   node scripts/create-monitor.mts you@example.com "Your Name"
 */

import bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";

import { generateTemporaryPassword } from "../lib/passwords.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { SystemRole } from "../lib/generated/prisma/enums.ts";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env on disk; DATABASE_URL may come from the environment instead.
}

const [emailArg, ...nameParts] = process.argv.slice(2);
const email = emailArg?.trim().toLowerCase();
const name = nameParts.join(" ").trim();

if (!email || !email.includes("@") || !name) {
  console.error('Usage: node scripts/create-monitor.mts <email> "<full name>"');
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

try {
  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    console.error(`An account for ${email} already exists. Nothing changed.`);
    process.exitCode = 1;
  } else {
    const temporaryPassword = generateTemporaryPassword();

    await prisma.user.create({
      data: {
        email,
        name,
        passwordHash: await bcrypt.hash(temporaryPassword, 10),
        systemRole: SystemRole.SYSTEM_MONITOR,
        mustChangePassword: true,
      },
    });

    console.log(`System Monitor created: ${email}`);
    console.log(`Temporary password (shown once): ${temporaryPassword}`);
    console.log("Sign in and you will be asked to choose a new password.");
  }
} finally {
  await prisma.$disconnect();
}
