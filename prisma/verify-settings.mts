/**
 * Data-layer checks for Settings, stage 1 (2026-11-09): the school's contact
 * details and the academic calendar.
 *
 * Runs `createNextAcademicYear` and `setCurrentTerm` (lib/academic-calendar.ts)
 * themselves against the real database, on two schools of its own: the next
 * year and its terms, refusing a second one, two presses at once; making a
 * term current within a year and into the next, refusing an earlier year and
 * another school's term; at most one current year and term per school
 * (partial unique indexes), two switches at once; the contact CHECKs; and
 * RESTRICT from the users recorded.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-settings.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { createNextAcademicYear, setCurrentTerm, setTermDates } from "../lib/academic-calendar.ts";
import { academicYearBounds, termsFor } from "../lib/academic-year.ts";
import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { Prisma, PrismaClient } from "../lib/generated/prisma/client.ts";
import { SchoolType } from "../lib/generated/prisma/enums.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-settings";
const USER_EMAIL = "zz-verify-settings@verify.test";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

/** The error's code, plus the violated constraint when the pg adapter names one. */
async function rejected(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const meta = error.meta as
        | { driverAdapterError?: { cause?: { constraint?: { index?: string }; originalMessage?: string } } }
        | undefined;
      const cause = meta?.driverAdapterError?.cause;
      const detail = cause?.constraint?.index ?? cause?.originalMessage ?? "";
      return `${error.code} ${detail}`.trim();
    }
    return error instanceof Error ? error.message.split("\n").at(-1)!.slice(0, 160) : "error";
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
  // Discipline records first: they are RESTRICT from the term and the user.
  const ids = (
    await withRetry(() => prisma.school.findMany({ where: { slug: { startsWith: SLUG } }, select: { id: true } }))
  ).map((s) => s.id);
  await withRetry(() => prisma.disciplineRecord.deleteMany({ where: { schoolId: { in: ids } } }));
  // Then schools (their years go with them): both point at the user, RESTRICT.
  await withRetry(() => prisma.school.deleteMany({ where: { slug: { startsWith: SLUG } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: USER_EMAIL } }));
}

/** A school on 2026-2027, Term 1 current, as `createSchoolAction` leaves one. */
async function school(suffix: string) {
  const created = await prisma.school.create({
    data: {
      name: `[verify-settings] ${suffix}`,
      slug: `${SLUG}-${suffix}`,
      type: SchoolType.PRIMARY,
      residency: "DAY",
      location: "Test",
      studentNumberPrefix: `ZZS${suffix.toUpperCase()}`,
    },
  });
  const year = await prisma.academicYear.create({
    data: { schoolId: created.id, ...academicYearBounds(2026), isCurrent: true },
  });
  await prisma.term.createMany({
    data: termsFor(2026).map((term) => ({
      schoolId: created.id,
      academicYearId: year.id,
      ...term,
      isCurrent: term.sequence === 1,
    })),
  });
  return created;
}

async function calendarOf(schoolId: string) {
  const [years, terms] = await Promise.all([
    prisma.academicYear.findMany({ where: { schoolId }, orderBy: { startDate: "asc" } }),
    prisma.term.findMany({
      where: { schoolId },
      orderBy: { startDate: "asc" },
      include: { academicYear: { select: { name: true } } },
    }),
  ]);
  const termNamed = (year: string, name: string) =>
    terms.find((term) => term.academicYear.name === year && term.name === name)!;
  return {
    years,
    terms,
    termNamed,
    currentYears: years.filter((year) => year.isCurrent).map((year) => year.name),
    currentTerms: terms.filter((term) => term.isCurrent).map((term) => `${term.academicYear.name} ${term.name}`),
  };
}

try {
  await cleanup();

  const user = await prisma.user.create({
    data: { email: USER_EMAIL, name: "ZZ Verify Settings", passwordHash: "unusable" },
  });
  const a = await school("a");
  const b = await school("b");

  console.log("Creating the next academic year");
  const created = await createNextAcademicYear(prisma, a.id, user.id);
  let calendar = await calendarOf(a.id);
  const next = calendar.years.find((year) => year.name === "2027-2028");
  ok("creates 2027-2028", created.ok && created.yearName === "2027-2028" && next !== undefined);
  ok(
    "1 Sep 2027 to 31 Aug 2028, recording who created it",
    next?.startDate.toISOString().startsWith("2027-09-01") === true &&
      next?.endDate.toISOString().startsWith("2028-08-31") === true &&
      next?.createdById === user.id,
  );
  ok(
    "with its three terms, none current",
    calendar.terms.filter((term) => term.academicYearId === next?.id).map((term) => term.name).join() ===
      "Term 1,Term 2,Term 3" && calendar.terms.filter((term) => term.academicYearId === next?.id && term.isCurrent).length === 0,
  );
  ok("the school stays on 2026-2027, Term 1", calendar.currentTerms.join() === "2026-2027 Term 1" && calendar.currentYears.join() === "2026-2027");

  const again = await createNextAcademicYear(prisma, a.id, user.id);
  ok("a second press is refused while 2027-2028 waits", !again.ok && /2027-2028 is already set up/.test(again.error));
  ok(
    "the unique year name refuses a duplicate written directly",
    (
      await rejected(() =>
        prisma.academicYear.create({ data: { schoolId: a.id, ...academicYearBounds(2027) } }),
      )
    )?.includes("schoolId_name") === true,
  );

  const raced = await Promise.all([
    createNextAcademicYear(prisma, b.id, user.id),
    createNextAcademicYear(prisma, b.id, user.id),
  ]);
  ok(
    "two presses at once in another school: one year made, the other told",
    raced.filter((result) => result.ok).length === 1 &&
      (await prisma.academicYear.count({ where: { schoolId: b.id, name: "2027-2028" } })) === 1 &&
      (await prisma.term.count({ where: { schoolId: b.id, academicYear: { name: "2027-2028" } } })) === 3,
    raced.map((result) => (result.ok ? "ok" : result.error)).join(" | "),
  );

  console.log("Making a term current");
  const term2 = calendar.termNamed("2026-2027", "Term 2");
  const sameYear = await setCurrentTerm(prisma, a.id, term2.id);
  calendar = await calendarOf(a.id);
  ok(
    "Term 2 of the same year: one current term, the year unchanged",
    sameYear.ok && sameYear.move === "same-year" && calendar.currentTerms.join() === "2026-2027 Term 2" && calendar.currentYears.join() === "2026-2027",
  );

  const already = await setCurrentTerm(prisma, a.id, term2.id);
  ok("the current term again is refused", !already.ok && /already the current term/.test(already.error));

  const bTerm = (await calendarOf(b.id)).termNamed("2026-2027", "Term 3");
  const foreign = await setCurrentTerm(prisma, a.id, bTerm.id);
  ok(
    "another school's term is not found, and changes nothing",
    !foreign.ok &&
      /does not belong/.test(foreign.error) &&
      (await calendarOf(b.id)).currentTerms.join() === "2026-2027 Term 1",
  );

  const nextTerm1 = calendar.termNamed("2027-2028", "Term 1");
  const moved = await setCurrentTerm(prisma, a.id, nextTerm1.id);
  calendar = await calendarOf(a.id);
  ok(
    "Term 1 of 2027-2028 moves the school: that term and that year, alone",
    moved.ok && moved.move === "later-year" && calendar.currentTerms.join() === "2027-2028 Term 1" && calendar.currentYears.join() === "2027-2028",
  );

  const back = await setCurrentTerm(prisma, a.id, calendar.termNamed("2026-2027", "Term 3").id);
  calendar = await calendarOf(a.id);
  ok(
    "going back to 2026-2027 is refused, and changes nothing",
    !back.ok && /earlier academic year/.test(back.error) && calendar.currentTerms.join() === "2027-2028 Term 1",
  );

  const after = await createNextAcademicYear(prisma, a.id, user.id);
  ok("once moved on, the next press makes 2028-2029", after.ok && after.yearName === "2028-2029");

  console.log("One current year and term per school");
  ok(
    "a second current term is refused by Term_one_current",
    (
      await rejected(() =>
        prisma.term.update({ where: { id: calendar.termNamed("2027-2028", "Term 2").id }, data: { isCurrent: true } }),
      )
    )?.includes("Term_one_current") === true,
  );
  ok(
    "a second current year is refused by AcademicYear_one_current",
    (
      await rejected(() =>
        prisma.academicYear.update({ where: { id: calendar.years[0].id }, data: { isCurrent: true } }),
      )
    )?.includes("AcademicYear_one_current") === true,
  );

  const bCalendar = await calendarOf(b.id);
  const switches = await Promise.all([
    setCurrentTerm(prisma, b.id, bCalendar.termNamed("2026-2027", "Term 2").id),
    setCurrentTerm(prisma, b.id, bCalendar.termNamed("2026-2027", "Term 3").id),
  ]);
  const bAfter = await calendarOf(b.id);
  ok(
    "two switches at once leave one current term; a loser is told to reload",
    bAfter.currentTerms.length === 1 &&
      switches.some((result) => result.ok) &&
      switches.every((result) => result.ok || /at the same moment/.test(result.error)),
    `${bAfter.currentTerms.join()} — ${switches.map((result) => (result.ok ? "ok" : result.error)).join(" | ")}`,
  );

  console.log("Term dates");
  // School a is on 2027-2028, Term 1; 2026-2027 is finished.
  const t1 = calendar.termNamed("2027-2028", "Term 1");
  const t2 = calendar.termNamed("2027-2028", "Term 2");
  const d = (value: string) => new Date(`${value}T00:00:00.000Z`);

  const holiday = await setTermDates(prisma, a.id, t1.id, { startDate: d("2027-09-08"), endDate: d("2027-12-17") }, user.id);
  const t1After = await prisma.term.findUniqueOrThrow({ where: { id: t1.id } });
  ok(
    "Term 1 can end early, leaving a holiday before Term 2; who changed it is kept",
    holiday.ok &&
      t1After.startDate.toISOString().startsWith("2027-09-08") &&
      t1After.endDate.toISOString().startsWith("2027-12-17") &&
      t1After.datesUpdatedById === user.id,
  );
  ok(
    "its neighbour is untouched",
    (await prisma.term.findUniqueOrThrow({ where: { id: t2.id } })).startDate.toISOString().startsWith("2028-01-01"),
  );

  const overlap = await setTermDates(prisma, a.id, t2.id, { startDate: d("2027-12-10"), endDate: d("2028-04-02") }, user.id);
  ok("Term 2 cannot start before Term 1 ends", !overlap.ok && /must start after Term 1 ends/.test(overlap.error));

  const outsideYear = await setTermDates(prisma, a.id, t1.id, { startDate: d("2027-08-25"), endDate: d("2027-12-17") }, user.id);
  ok("nor can a term leave its year", !outsideYear.ok && /must fall within 2027-2028/.test(outsideYear.error));

  const unchanged = await setTermDates(prisma, a.id, t1.id, { startDate: d("2027-09-08"), endDate: d("2027-12-17") }, user.id);
  ok("the same dates again change nothing", !unchanged.ok && unchanged.error === "Nothing has changed.");

  const finished = await setTermDates(
    prisma,
    a.id,
    calendar.termNamed("2026-2027", "Term 2").id,
    { startDate: d("2027-01-05"), endDate: d("2027-04-02") },
    user.id,
  );
  ok("a finished year's dates stay as they were", !finished.ok && /is finished/.test(finished.error));

  const foreignDates = await setTermDates(prisma, a.id, bTerm.id, { startDate: d("2027-05-01"), endDate: d("2027-07-30") }, user.id);
  ok("another school's term is not found", !foreignDates.ok && /does not belong/.test(foreignDates.error));

  ok(
    "the database refuses an end before the start (Term_dates_check)",
    (
      await rejected(() =>
        prisma.term.update({ where: { id: t2.id }, data: { startDate: d("2028-03-01"), endDate: d("2028-02-01") } }),
      )
    )?.includes("Term_dates_check") === true,
  );

  // A violation filed in Term 1 on 15 Dec: Term 1 cannot end before it.
  const student = await prisma.student.create({
    data: { schoolId: a.id, studentNumber: "ZZSA20270001", name: "ZZ Verify Settings", admissionDate: d("2027-09-01") },
  });
  const violation = await prisma.violation.create({
    data: { schoolId: a.id, name: "ZZ lateness", category: "ATTENDANCE", defaultDeduction: 1 },
  });
  await prisma.disciplineRecord.create({
    data: {
      schoolId: a.id,
      studentId: student.id,
      violationId: violation.id,
      termId: t1.id,
      recordedById: user.id,
      pointsDeducted: 1,
      occurredAt: d("2027-12-15"),
    },
  });
  const cut = await setTermDates(prisma, a.id, t1.id, { startDate: d("2027-09-08"), endDate: d("2027-12-10") }, user.id);
  ok(
    "dates that would leave a violation outside the term are refused",
    !cut.ok && /records on 15 Dec 2027/.test(cut.error),
    cut.ok ? "accepted" : cut.error,
  );
  const covered = await setTermDates(prisma, a.id, t1.id, { startDate: d("2027-09-08"), endDate: d("2027-12-15") }, user.id);
  ok("dates that still cover it are accepted", covered.ok);
  await prisma.disciplineRecord.deleteMany({ where: { schoolId: a.id } });

  const raceDates = await Promise.all([
    setTermDates(prisma, a.id, t1.id, { startDate: d("2027-09-08"), endDate: d("2028-01-20") }, user.id),
    setTermDates(prisma, a.id, t2.id, { startDate: d("2028-01-10"), endDate: d("2028-04-30") }, user.id),
  ]);
  const [r1, r2] = await Promise.all([
    prisma.term.findUniqueOrThrow({ where: { id: t1.id } }),
    prisma.term.findUniqueOrThrow({ where: { id: t2.id } }),
  ]);
  ok(
    "two edits at once that would overlap: the terms are locked, one is refused",
    r1.endDate < r2.startDate && raceDates.filter((result) => result.ok).length === 1,
    raceDates.map((result) => (result.ok ? "ok" : result.error)).join(" | "),
  );

  console.log("Contact details");
  const saved = await prisma.school.update({
    where: { id: a.id },
    data: { name: "[verify-settings] a renamed", phone: "0788 123 456", email: "info@verify.test", postalAddress: "P.O. Box 1 Kigali", updatedById: user.id },
  });
  ok("a rename and contact details save, with who changed them", saved.name.endsWith("renamed") && saved.updatedById === user.id);
  ok(
    "a blank phone is refused by School_phone_check",
    (await rejected(() => prisma.school.update({ where: { id: a.id }, data: { phone: "   " } })))?.includes(
      "School_phone_check",
    ) === true,
  );
  ok(
    "an email over 160 characters is refused",
    (await rejected(() => prisma.school.update({ where: { id: a.id }, data: { email: `${"x".repeat(160)}@t.rw` } }))) !== null,
  );
  ok(
    "a P.O. Box over 80 characters is refused",
    (await rejected(() => prisma.school.update({ where: { id: a.id }, data: { postalAddress: "x".repeat(81) } }))) !== null,
  );
  ok(
    "clearing them is allowed",
    (await rejected(() => prisma.school.update({ where: { id: a.id }, data: { phone: null, email: null, postalAddress: null } }))) === null,
  );

  console.log("RESTRICT");
  const restricted = await rejected(() => prisma.user.delete({ where: { id: user.id } }));
  ok("the user who changed a school or created a year cannot be deleted", restricted?.startsWith("P2003") === true, restricted ?? "");
} catch (error) {
  console.error(error);
  fail += 1;
} finally {
  await cleanup().catch((error) => {
    console.error("CLEANUP FAILED", error);
    fail += 1;
  });
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
