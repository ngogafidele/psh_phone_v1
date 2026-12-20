/**
 * Creates or removes throwaway invoices for Kigali Heights, so the HTTP suite
 * can prove the school's invoice PDFs are its administrators' alone.
 *
 *   node scripts/invoice-fixture.mjs create   # prints INVOICE_ID / REMOVED_INVOICE_ID / INVOICE_NUMBER
 *   node scripts/invoice-fixture.mjs remove
 *
 * Two invoices in the year 2099, marked with the note ZZ-AUTHZ-INVOICE: one
 * live, one removed (which must read as missing). Created as the seeded
 * monitor. Removing deletes them outright, history included, so the numbers
 * 2099 uses are only ever test ones.
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../lib/generated/prisma/client.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const MARKER = "ZZ-AUTHZ-INVOICE";
const YEAR = 2099;

const mode = process.argv[2];

async function remove() {
  // Lines and history go with the invoice (CASCADE).
  await prisma.systemInvoice.deleteMany({ where: { notes: MARKER } });
}

if (mode === "remove") {
  await remove();
  console.log("removed");
} else if (mode === "create") {
  await remove();

  const [school, monitor] = await Promise.all([
    prisma.school.findUnique({ where: { slug: "kigali-heights-academy" }, select: { id: true } }),
    prisma.user.findUnique({ where: { email: "monitor@sms.demo" }, select: { id: true } }),
  ]);

  if (!school || !monitor) {
    console.error("Seed the demo data first: npx prisma db seed");
    process.exit(1);
  }

  const last = await prisma.systemInvoice.aggregate({ where: { year: YEAR }, _max: { sequence: true } });
  const next = (last._max.sequence ?? 0) + 1;

  const make = (sequence, removed) =>
    prisma.systemInvoice.create({
      data: {
        schoolId: school.id,
        year: YEAR,
        sequence,
        issuedOn: new Date(Date.UTC(YEAR, 0, 10)),
        dueOn: new Date(Date.UTC(YEAR, 1, 9)),
        notes: MARKER,
        createdById: monitor.id,
        updatedById: monitor.id,
        ...(removed ? { deletedAt: new Date(), deletedById: monitor.id } : {}),
        lines: { create: [{ position: 1, description: "Authorization check", quantity: 1, unitPrice: 1000 }] },
      },
      select: { id: true },
    });

  const live = await make(next, false);
  const removed = await make(next + 1, true);

  console.log(`INVOICE_ID=${live.id}`);
  console.log(`REMOVED_INVOICE_ID=${removed.id}`);
  console.log(`INVOICE_NUMBER=INV-${YEAR}-${String(next).padStart(4, "0")}`);
} else {
  console.error("usage: node scripts/invoice-fixture.mjs create|remove");
  process.exit(1);
}

await prisma.$disconnect();
