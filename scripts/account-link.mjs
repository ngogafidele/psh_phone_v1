/**
 * Creates, inspects or removes a throwaway account with an open SETUP link,
 * so the HTTP suite can prove the link page works without a session and that
 * opening it uses nothing.
 *
 *   node scripts/account-link.mjs create     # prints LINK_PATH / LINK_EMAIL
 *   node scripts/account-link.mjs open       # prints "open" or "closed"
 *   node scripts/account-link.mjs username   # an account already set up with a
 *                                            # username: NAMED_USERNAME / _EMAIL / _PASSWORD
 *   node scripts/account-link.mjs remove
 *
 * The link is issued by the demo System Monitor through the real code. The
 * username account is Staff at Kigali Heights, so it has a page to land on.
 */

import bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";

import { issueAccountLink } from "../lib/account-links.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const EMAIL = "zz-account-link@example.invalid";
const USERNAME = "zz.link.holder";
const PASSWORD = "Username-Password-123";

const mode = process.argv[2];

async function remove() {
  await prisma.accountLink.deleteMany({ where: { user: { email: EMAIL } } });
  await prisma.user.deleteMany({ where: { email: EMAIL } });
}

if (mode === "remove") {
  await remove();
  console.log("removed");
} else if (mode === "open") {
  const open = await prisma.accountLink.count({
    where: { user: { email: EMAIL }, usedAt: null, revokedAt: null },
  });
  console.log(open === 1 ? "open" : "closed");
} else if (mode === "username") {
  await remove();

  const school = await prisma.school.findUnique({
    where: { slug: "kigali-heights-academy" },
    select: { id: true },
  });

  if (!school) {
    console.error("Seed the demo schools first: npx prisma db seed");
    process.exit(1);
  }

  await prisma.user.create({
    data: {
      email: EMAIL,
      username: USERNAME,
      name: "Named Account",
      passwordHash: await bcrypt.hash(PASSWORD, 10),
      memberships: { create: { schoolId: school.id, role: "STAFF" } },
    },
  });

  console.log(`NAMED_USERNAME=${USERNAME}`);
  console.log(`NAMED_EMAIL=${EMAIL}`);
  console.log(`NAMED_PASSWORD=${PASSWORD}`);
} else if (mode === "create") {
  await remove();

  const monitor = await prisma.user.findUnique({
    where: { email: "monitor@sms.demo" },
    select: { id: true },
  });

  if (!monitor) {
    console.error("Seed the demo accounts first: npx prisma db seed");
    process.exit(1);
  }

  const user = await prisma.user.create({
    data: {
      email: EMAIL,
      name: "Link Holder",
      passwordHash: "unusable",
      mustChangePassword: true,
    },
    select: { id: true },
  });
  const link = await issueAccountLink(prisma, {
    userId: user.id,
    purpose: "SETUP",
    issuedById: monitor.id,
  });

  console.log(`LINK_PATH=${new URL(link.url).pathname}`);
  console.log(`LINK_EMAIL=${EMAIL}`);
} else {
  console.error("usage: node scripts/account-link.mjs create|open|username|remove");
  process.exit(1);
}

await prisma.$disconnect();
