/**
 * Data-layer checks for invoices (2026-12-02): `SystemInvoice`, its lines and
 * its history `SystemInvoiceChange`.
 *
 * Against the real database: numbers are given one after another under the
 * advisory lock even when several are issued at once (the real
 * `nextInvoiceSequence`), a number is never given twice, removed ones
 * included; the CHECKs hold dates, the term's school copy, the paid pair, the
 * removed pair, notes and line values; a term must be the invoice's own
 * school's (composite FK); the snapshot the history keeps (the real
 * `readInvoiceSnapshot`) totals the lines; a deleted term leaves the invoice
 * without one (SET NULL); and a school's deletion takes its invoices with it.
 *
 * Its invoices are numbered in 2099 so they never meet real numbers.
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-invoices.mts
 */

import { isDeepStrictEqual } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { Prisma, PrismaClient } from "../lib/generated/prisma/client.ts";
import { SchoolType } from "../lib/generated/prisma/enums.ts";
import { nextInvoiceSequence, readInvoiceSnapshot } from "../lib/invoice-store.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const MONITOR_EMAIL = "zz-verify-invoices@verify.test";
const SLUG = "zz-verify-invoices";
const TAG = "[verify-invoices]";
const YEAR = 2099;

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

/**
 * Why a write was refused: the error code and, for a CHECK or a key, the
 * constraint's name, which the pg adapter puts only in the original message
 * (see context/gotchas.md). Null when it was not refused.
 */
async function refusal(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) return `${error.code} ${JSON.stringify(error.meta ?? {})}`;
    return error instanceof Error ? error.message : "error";
  }
}

async function withRetry<T>(work: () => Promise<T>, tries = 4): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_500 * attempt));
    }
  }
}

async function cleanup() {
  // Invoices first (their lines and history go with them), then the schools
  // and the monitor they name.
  await withRetry(() => prisma.systemInvoice.deleteMany({ where: { createdBy: { email: MONITOR_EMAIL } } }));
  await withRetry(() => prisma.school.deleteMany({ where: { slug: { startsWith: SLUG } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: MONITOR_EMAIL } }));
}

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

async function makeSchool(suffix: string, prefix: string) {
  const school = await prisma.school.create({
    data: {
      name: `${TAG} School ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      type: SchoolType.PRIMARY,
      residency: "DAY",
      location: "Test",
      studentNumberPrefix: prefix,
    },
  });
  const year = await prisma.academicYear.create({
    data: { schoolId: school.id, name: "2099-2100", startDate: day("2099-09-01"), endDate: day("2100-08-31") },
  });
  const term = await prisma.term.create({
    data: {
      schoolId: school.id,
      academicYearId: year.id,
      name: "Term 1",
      sequence: 1,
      startDate: day("2099-09-01"),
      endDate: day("2099-12-20"),
    },
  });
  return { school, term };
}

try {
  await cleanup();

  const monitor = await prisma.user.create({
    data: { email: MONITOR_EMAIL, name: "ZZ Verify Monitor", passwordHash: "unusable", systemRole: "SYSTEM_MONITOR" },
  });
  const by = { createdById: monitor.id, updatedById: monitor.id };
  const a = await makeSchool("a", "ZZIA");
  const b = await makeSchool("b", "ZZIB");

  const base = (sequence: number) => ({
    schoolId: a.school.id,
    year: YEAR,
    sequence,
    issuedOn: day("2099-09-05"),
    dueOn: day("2099-10-05"),
    ...by,
  });

  // -------------------------------------------------------------------------
  console.log("Numbering");

  // Five issued at the same moment, each as createInvoiceAction does it.
  const issued = await Promise.all(
    Array.from({ length: 5 }, () =>
      prisma.$transaction(async (tx) => {
        const sequence = await nextInvoiceSequence(tx, YEAR);
        await tx.systemInvoice.create({ data: base(sequence) });
        return sequence;
      }),
    ),
  );
  ok(
    "five issued at once get 1 to 5, none refused",
    [...issued].sort((x, y) => x - y).join(",") === "1,2,3,4,5",
    issued.join(","),
  );

  const duplicate = await refusal(() => prisma.systemInvoice.create({ data: base(3) }));
  ok("the same number twice is refused", duplicate?.includes("P2002") ?? false, duplicate ?? "accepted");

  const fifth = await prisma.systemInvoice.findFirstOrThrow({ where: { year: YEAR, sequence: 5 } });
  await prisma.systemInvoice.update({ where: { id: fifth.id }, data: { deletedAt: new Date(), deletedById: monitor.id } });
  const after = await prisma.$transaction((tx) => nextInvoiceSequence(tx, YEAR));
  ok("a removed invoice's number is not given again", after === 6, `next ${after}`);

  // -------------------------------------------------------------------------
  console.log("\nConstraints");

  const checks: [string, string, () => Promise<unknown>][] = [
    [
      "due before issued",
      "SystemInvoice_dates_check",
      () => prisma.systemInvoice.create({ data: { ...base(50), dueOn: day("2099-09-04") } }),
    ],
    [
      "a number 0",
      "SystemInvoice_number_check",
      () => prisma.systemInvoice.create({ data: base(0) }),
    ],
    [
      "a term with no school copy",
      "SystemInvoice_term_school_check",
      () =>
        prisma.$executeRaw`INSERT INTO "SystemInvoice" ("id","schoolId","year","sequence","termId","issuedOn","dueOn","createdById","updatedById","updatedAt")
          VALUES ('zz-verify-term-copy', ${a.school.id}, ${YEAR}, 51, ${a.term.id}, now(), now(), ${monitor.id}, ${monitor.id}, now())`,
    ],
    [
      "another school's term (copy pointing there)",
      "SystemInvoice_term_school_check",
      () => prisma.systemInvoice.create({ data: { ...base(52), termId: b.term.id, termSchoolId: b.school.id } }),
    ],
    [
      "another school's term (copy saying this school)",
      "SystemInvoice_termId_termSchoolId_fkey",
      () => prisma.systemInvoice.create({ data: { ...base(53), termId: b.term.id, termSchoolId: a.school.id } }),
    ],
    [
      "paid with no one marking it",
      "SystemInvoice_paid_check",
      () => prisma.systemInvoice.create({ data: { ...base(54), paidOn: day("2099-09-10") } }),
    ],
    [
      "removed with no one removing it",
      "SystemInvoice_deleted_check",
      () => prisma.systemInvoice.create({ data: { ...base(55), deletedAt: new Date() } }),
    ],
    [
      "a blank note",
      "SystemInvoice_notes_check",
      () => prisma.systemInvoice.create({ data: { ...base(56), notes: "   " } }),
    ],
    [
      "a blank line",
      "SystemInvoiceLine_values_check",
      () =>
        prisma.systemInvoice.create({
          data: { ...base(57), lines: { create: [{ position: 1, description: " ", quantity: 1, unitPrice: 1 }] } },
        }),
    ],
    [
      "a line of none",
      "SystemInvoiceLine_values_check",
      () =>
        prisma.systemInvoice.create({
          data: { ...base(58), lines: { create: [{ position: 1, description: "X", quantity: 0, unitPrice: 1 }] } },
        }),
    ],
    [
      "a negative price",
      "SystemInvoiceLine_values_check",
      () =>
        prisma.systemInvoice.create({
          data: { ...base(59), lines: { create: [{ position: 1, description: "X", quantity: 1, unitPrice: -1 }] } },
        }),
    ],
  ];
  for (const [name, constraint, write] of checks) {
    const why = await refusal(write);
    ok(`${name} is refused by ${constraint}`, why?.includes(constraint) ?? false, why ? undefined : "accepted");
  }

  // -------------------------------------------------------------------------
  console.log("\nAn invoice with its term, lines and history");

  const invoice = await prisma.systemInvoice.create({
    data: {
      ...base(60),
      termId: a.term.id,
      termSchoolId: a.school.id,
      notes: `${TAG} note`,
      lines: {
        create: [
          { position: 1, description: "Subscription, Term 1", quantity: 1, unitPrice: 300_000 },
          { position: 2, description: "Extra SMS", quantity: 250, unitPrice: 15 },
          { position: 3, description: "Training, included", quantity: 1, unitPrice: 0 },
        ],
      },
    },
  });

  const snapshot = await prisma.$transaction((tx) => readInvoiceSnapshot(tx, invoice.id));
  ok("the snapshot totals the lines", snapshot?.total === 303_750, String(snapshot?.total));
  ok("the snapshot names the term with its year", snapshot?.term?.label === "Term 1, 2099-2100", snapshot?.term?.label);
  ok("the snapshot keeps the lines in order", snapshot?.lines.map((line) => line.description).join("|") === "Subscription, Term 1|Extra SMS|Training, included");

  await prisma.systemInvoiceChange.create({
    data: {
      invoiceId: invoice.id,
      action: "CREATED",
      snapshot: snapshot as unknown as Prisma.InputJsonValue,
      changedById: monitor.id,
    },
  });
  const stored = await prisma.systemInvoiceChange.findFirstOrThrow({ where: { invoiceId: invoice.id } });
  // jsonb reorders an object's keys, so compare values, not the serialised text.
  ok("the history keeps the snapshot as written", isDeepStrictEqual(stored.snapshot, JSON.parse(JSON.stringify(snapshot))));

  const paid = await prisma.systemInvoice.updateMany({
    where: { id: invoice.id, paidOn: null },
    data: { paidOn: day("2099-09-20"), paidMarkedById: monitor.id },
  });
  const paidAgain = await prisma.systemInvoice.updateMany({
    where: { id: invoice.id, paidOn: null },
    data: { paidOn: day("2099-09-21"), paidMarkedById: monitor.id },
  });
  ok("marking paid is conditional: the second press changes nothing", paid.count === 1 && paidAgain.count === 0);

  const takenUser = await refusal(() => prisma.user.delete({ where: { id: monitor.id } }));
  ok("the monitor named on an invoice cannot be deleted (Restrict)", takenUser?.includes("P2003") ?? false, takenUser ?? "deleted");

  // -------------------------------------------------------------------------
  console.log("\nWhat goes with a term or a school");

  await prisma.term.delete({ where: { id: a.term.id } });
  const termless = await prisma.systemInvoice.findUniqueOrThrow({ where: { id: invoice.id } });
  ok("a deleted term leaves the invoice without one (SET NULL)", termless.termId === null && termless.termSchoolId === null);

  await prisma.school.delete({ where: { id: a.school.id } });
  const left = await prisma.systemInvoice.count({ where: { schoolId: a.school.id } });
  const lines = await prisma.systemInvoiceLine.count({ where: { invoiceId: invoice.id } });
  const history = await prisma.systemInvoiceChange.count({ where: { invoiceId: invoice.id } });
  ok("a deleted school takes its invoices, lines and history (CASCADE)", left === 0 && lines === 0 && history === 0);
} catch (error) {
  fail += 1;
  console.error(error);
} finally {
  await cleanup().catch((error) => {
    fail += 1;
    console.error("Cleanup failed:", error);
  });
  await prisma.$disconnect();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail > 0 ? 1 : 0);
}
