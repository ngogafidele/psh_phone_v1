// Relative imports, and the client passed in, so `prisma/verify-settings.mts`
// runs these exact statements under plain node.
import { nextAcademicYear, recordsOutsideProblem, termDatesProblem, termMove } from "./academic-year.ts";
import { TRANSACTION_OPTIONS } from "./constants.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { isUniqueViolation } from "./prisma-errors.ts";

/**
 * The school's academic calendar (Settings, 2026-11-09): which term, and so
 * which academic year, the school is on, and preparing the next year.
 *
 * Callers authorise first and pass the school they were authorised for; every
 * statement here is filtered on it, so another school's term is not found.
 */

export type CalendarResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const RACE = "Someone else changed the school's calendar at the same moment. Reload the page and try again.";

/**
 * Makes a term the school's current one, and its academic year the current
 * year, in one transaction. Moving on to a later year is how a school starts
 * it; going back to an earlier year is refused.
 *
 * Nothing else changes: discipline scores, marks and rosters are all worked
 * out per term and per year, so the previous term keeps everything it had.
 * The partial unique indexes allow one current year and one current term per
 * school, so two people switching at once cannot leave two current terms:
 * the second is told to reload.
 */
export async function setCurrentTerm(
  db: PrismaClient,
  schoolId: string,
  termId: string,
): Promise<CalendarResult<{ move: "same-year" | "later-year"; termName: string; yearName: string }>> {
  const [term, currentYear] = await Promise.all([
    db.term.findFirst({
      where: { id: termId, schoolId },
      select: {
        id: true,
        name: true,
        isCurrent: true,
        academicYear: { select: { id: true, name: true, startDate: true, isCurrent: true } },
      },
    }),
    db.academicYear.findFirst({
      where: { schoolId, isCurrent: true },
      select: { id: true, startDate: true },
    }),
  ]);

  if (!term) {
    return { ok: false, error: "That term does not belong to this school." };
  }

  const move = termMove(currentYear, term.academicYear);

  if (move === "earlier-year") {
    return {
      ok: false,
      error: `${term.academicYear.name} is an earlier academic year. A school cannot go back to a year it has finished.`,
    };
  }

  if (term.isCurrent && term.academicYear.isCurrent) {
    return { ok: false, error: `${term.name} of ${term.academicYear.name} is already the current term.` };
  }

  try {
    await db.$transaction(
      [
        db.term.updateMany({
          where: { schoolId, isCurrent: true, id: { not: term.id } },
          data: { isCurrent: false },
        }),
        db.academicYear.updateMany({
          where: { schoolId, isCurrent: true, id: { not: term.academicYear.id } },
          data: { isCurrent: false },
        }),
        db.academicYear.update({ where: { id: term.academicYear.id }, data: { isCurrent: true } }),
        db.term.update({ where: { id: term.id }, data: { isCurrent: true } }),
      ],
      TRANSACTION_OPTIONS,
    );
  } catch (error) {
    if (isUniqueViolation(error, "_one_current")) {
      return { ok: false, error: RACE };
    }
    throw error;
  }

  return { ok: true, move, termName: term.name, yearName: term.academicYear.name };
}

/**
 * Creates the academic year after the school's newest, with its three terms,
 * none of them current. Refused while a later year is already waiting
 * (`nextAcademicYear`); two presses at once meet the unique year name, and
 * the second is told the year exists.
 */
export async function createNextAcademicYear(
  db: PrismaClient,
  schoolId: string,
  createdById: string,
  today: Date = new Date(),
): Promise<CalendarResult<{ yearName: string }>> {
  const years = await db.academicYear.findMany({
    where: { schoolId },
    select: { id: true, name: true, startDate: true, isCurrent: true },
  });

  const plan = nextAcademicYear(years, years.find((year) => year.isCurrent)?.id ?? null, today);

  if (!plan.ok) {
    return plan;
  }

  try {
    await db.$transaction(async (tx) => {
      const year = await tx.academicYear.create({
        data: { schoolId, ...plan.year, isCurrent: false, createdById },
        select: { id: true },
      });
      await tx.term.createMany({
        data: plan.terms.map((term) => ({ schoolId, academicYearId: year.id, ...term, isCurrent: false })),
      });
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    if (isUniqueViolation(error, "schoolId_name")) {
      return { ok: false, error: `${plan.year.name} has already been created.` };
    }
    throw error;
  }

  return { ok: true, yearName: plan.year.name };
}

/**
 * Changes a term's start and end (Settings, 2026-11-09). Terms of the current
 * year and later ones only; a finished year's dates stay as they were.
 *
 * The dates must fit the year and the other terms (`termDatesProblem`;
 * holidays between terms are allowed) and still cover every discipline
 * record and staff attendance day already filed under the term, deleted ones
 * included, since a restored record keeps its term (`recordsOutsideProblem`).
 *
 * The year's terms are locked for the check and the write, so two people
 * editing neighbouring terms at once cannot leave them overlapping. Recording
 * a violation or attendance does not take that lock: one recorded in the
 * instant between the check and the write could fall outside the new dates.
 *
 * Marks are filed by term, not by date, but who is on a term's mark sheets
 * and report cards is whoever was enrolled during its dates (`termRoster`),
 * so new dates can change that.
 */
export async function setTermDates(
  db: PrismaClient,
  schoolId: string,
  termId: string,
  dates: { startDate: Date; endDate: Date },
  updatedById: string,
): Promise<CalendarResult<{ termName: string; yearName: string }>> {
  const found = await db.term.findFirst({
    where: { id: termId, schoolId },
    select: { academicYearId: true },
  });

  if (!found) {
    return { ok: false, error: "That term does not belong to this school." };
  }

  return db.$transaction(async (tx): Promise<CalendarResult<{ termName: string; yearName: string }>> => {
    await tx.$queryRaw`SELECT id FROM "Term" WHERE "academicYearId" = ${found.academicYearId} AND "schoolId" = ${schoolId} FOR UPDATE`;

    const [year, currentYear] = await Promise.all([
      tx.academicYear.findFirstOrThrow({
        where: { id: found.academicYearId, schoolId },
        select: {
          name: true,
          startDate: true,
          endDate: true,
          terms: { select: { id: true, name: true, sequence: true, startDate: true, endDate: true } },
        },
      }),
      tx.academicYear.findFirst({ where: { schoolId, isCurrent: true }, select: { startDate: true } }),
    ]);
    const term = year.terms.find((candidate) => candidate.id === termId)!;

    if (currentYear && year.startDate < currentYear.startDate) {
      return { ok: false, error: `${year.name} is finished; its term dates stay as they were.` };
    }

    if (
      term.startDate.getTime() === dates.startDate.getTime() &&
      term.endDate.getTime() === dates.endDate.getTime()
    ) {
      return { ok: false, error: "Nothing has changed." };
    }

    const fit = termDatesProblem(term, dates, year, year.terms);
    if (fit) return { ok: false, error: fit };

    const [discipline, attendance] = await Promise.all([
      tx.disciplineRecord.aggregate({
        where: { schoolId, termId },
        _min: { occurredAt: true },
        _max: { occurredAt: true },
      }),
      tx.staffAttendanceRecord.aggregate({
        where: { schoolId, termId },
        _min: { date: true },
        _max: { date: true },
      }),
    ]);
    const firsts = [discipline._min.occurredAt, attendance._min.date].filter((value): value is Date => value !== null);
    const lasts = [discipline._max.occurredAt, attendance._max.date].filter((value): value is Date => value !== null);
    const recorded =
      firsts.length > 0
        ? {
            first: new Date(Math.min(...firsts.map((value) => value.getTime()))),
            last: new Date(Math.max(...lasts.map((value) => value.getTime()))),
          }
        : null;

    const outside = recordsOutsideProblem(term.name, dates, recorded);
    if (outside) return { ok: false, error: outside };

    await tx.term.update({
      where: { id: term.id },
      data: { startDate: dates.startDate, endDate: dates.endDate, datesUpdatedById: updatedById },
    });

    return { ok: true, termName: term.name, yearName: year.name };
  }, TRANSACTION_OPTIONS);
}
