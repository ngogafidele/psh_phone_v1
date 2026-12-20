/**
 * Switches features off for Kigali Heights, or back on, so the HTTP suite can
 * prove a switched-off feature is refused to the school and not to a monitor.
 *
 *   node scripts/switched-off-features.mjs off       # prints SWITCHED_OFF
 *   node scripts/switched-off-features.mjs restore
 *
 * `off` refuses to run if the school already has switches of its own, so a
 * real choice is never overwritten; `restore` removes only what `off` wrote.
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../lib/generated/prisma/client.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const FEATURES = ["staff", "discipline", "permissions", "studies", "messaging", "reports"];

const mode = process.argv[2];

const school = await prisma.school.findUnique({
  where: { slug: "kigali-heights-academy" },
  select: { id: true },
});
const monitor = await prisma.user.findUnique({
  where: { email: "monitor@sms.demo" },
  select: { id: true },
});

if (!school || !monitor) {
  console.error("Seed the demo data first: npx prisma db seed");
  process.exit(1);
}

if (mode === "restore") {
  await prisma.schoolFeatureSetting.deleteMany({
    where: { schoolId: school.id, feature: { in: FEATURES }, changedById: monitor.id },
  });
  console.log("restored");
} else if (mode === "off") {
  if ((await prisma.schoolFeatureSetting.count({ where: { schoolId: school.id } })) > 0) {
    console.error("Kigali Heights already has feature switches; not touching them.");
    process.exit(1);
  }

  await prisma.schoolFeatureSetting.createMany({
    data: FEATURES.map((feature) => ({
      schoolId: school.id,
      feature,
      enabled: false,
      changedById: monitor.id,
    })),
  });
  console.log(`SWITCHED_OFF="${FEATURES.join(" ")}"`);
} else {
  console.error("Usage: node scripts/switched-off-features.mjs off|restore");
  process.exit(1);
}

await prisma.$disconnect();
