/**
 * Marks one Kigali Heights student deleted, or restores them, so the HTTP
 * suite can prove a deleted student is gone from every page and only on the
 * monitor's Deleted page.
 *
 *   node scripts/soft-deleted.mjs delete <studentId>   # prints DELETED_NUMBER
 *   node scripts/soft-deleted.mjs restore <studentId>
 *
 * Only `deletedAt`/`deletedById` are written — the stamp the reads go by —
 * so restoring leaves the student exactly as they were. (The real action also
 * ends their enrolment; prisma/verify-deletions.mts covers that.) `delete`
 * refuses a student already deleted, and `restore` clears only its own stamp.
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../lib/generated/prisma/client.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const [mode, studentId] = process.argv.slice(2);

const monitor = await prisma.user.findUnique({
  where: { email: "monitor@sms.demo" },
  select: { id: true },
});

if (!monitor || !studentId) {
  console.error("usage: node scripts/soft-deleted.mjs delete|restore <studentId> (seeded data)");
  process.exit(1);
}

if (mode === "delete") {
  const student = await prisma.student.findFirst({
    where: { id: studentId, deletedAt: null },
    select: { studentNumber: true },
  });

  if (!student) {
    console.error("That student is missing or already deleted; not touching it.");
    process.exit(1);
  }

  await prisma.student.update({
    where: { id: studentId },
    data: { deletedAt: new Date(), deletedById: monitor.id },
  });
  console.log(`DELETED_NUMBER=${student.studentNumber}`);
} else if (mode === "restore") {
  await prisma.student.updateMany({
    where: { id: studentId, deletedById: monitor.id },
    data: { deletedAt: null, deletedById: null },
  });
  console.log("restored");
} else {
  console.error("usage: node scripts/soft-deleted.mjs delete|restore <studentId>");
  process.exit(1);
}

await prisma.$disconnect();
