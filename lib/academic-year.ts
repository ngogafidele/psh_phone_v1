// Relative rather than the "@/" alias so this pure-logic module can also be
// imported by the seed and the verification scripts, which run under plain node
// without the bundler's path mapping.

/**
 * The Rwandan school year.
 *
 * It begins in September and is named across the two calendar years it spans —
 * 2026-2027, not 2026. A date in January therefore belongs to the year that
 * started the previous September, which is the one thing this module exists to
 * get right consistently.
 */

/** September, zero-indexed as `Date` months are. */
export const ACADEMIC_YEAR_START_MONTH = 8;

/**
 * The calendar year in which the academic year covering `date` began.
 *
 * September to December → that same calendar year.
 * January to August → the previous one.
 */
export function academicYearStartYearFor(date: Date): number {
  return date.getUTCMonth() >= ACADEMIC_YEAR_START_MONTH
    ? date.getUTCFullYear()
    : date.getUTCFullYear() - 1;
}

/** "2026-2027" for a year beginning September 2026. */
export function academicYearName(startYear: number): string {
  return `${startYear}-${startYear + 1}`;
}

const utc = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month, day));

export type AcademicYearShape = {
  name: string;
  startDate: Date;
  endDate: Date;
};

export type TermShape = {
  name: string;
  sequence: number;
  startDate: Date;
  endDate: Date;
};

/** 1 September to 31 August the following year. */
export function academicYearBounds(startYear: number): AcademicYearShape {
  return {
    name: academicYearName(startYear),
    startDate: utc(startYear, ACADEMIC_YEAR_START_MONTH, 1),
    endDate: utc(startYear + 1, ACADEMIC_YEAR_START_MONTH - 1, 31),
  };
}

/**
 * Three terms covering the whole academic year with no gaps.
 *
 * Contiguous deliberately: discipline records and staff attendance both resolve
 * a term from the date of the incident, so a gap between terms is a date
 * nothing can be recorded against. Term 3 therefore runs through the August
 * break rather than stopping in July — the alternative is a month of the year
 * where the register cannot be corrected after the fact.
 *
 * These are only the starting dates. Since 2026-11-09 a school can change them
 * in Settings and leave holidays between terms (`termDatesProblem`), knowing
 * that nothing can be recorded on a day no term covers.
 */
export function termsFor(startYear: number): TermShape[] {
  return [
    {
      name: "Term 1",
      sequence: 1,
      startDate: utc(startYear, 8, 1), // 1 Sep
      endDate: utc(startYear, 11, 31), // 31 Dec
    },
    {
      name: "Term 2",
      sequence: 2,
      startDate: utc(startYear + 1, 0, 1), // 1 Jan
      endDate: utc(startYear + 1, 3, 30), // 30 Apr
    },
    {
      name: "Term 3",
      sequence: 3,
      startDate: utc(startYear + 1, 4, 1), // 1 May
      endDate: utc(startYear + 1, 7, 31), // 31 Aug
    },
  ];
}

/**
 * The academic year "Create next academic year" makes (Settings, 2026-11-09):
 * the one after the school's newest, with its three terms. A school with no
 * year at all gets the year containing `today`.
 *
 * Refused while a year after the current one is already waiting: a school
 * prepares one year ahead, never two.
 */
export function nextAcademicYear(
  years: { id: string; name: string; startDate: Date }[],
  currentYearId: string | null,
  today: Date,
):
  | { ok: true; startYear: number; year: AcademicYearShape; terms: TermShape[] }
  | { ok: false; error: string } {
  const newest = [...years].sort((a, b) => b.startDate.getTime() - a.startDate.getTime())[0] ?? null;

  if (newest && currentYearId && newest.id !== currentYearId) {
    return {
      ok: false,
      error: `${newest.name} is already set up. Make one of its terms current before creating the year after it.`,
    };
  }

  const startYear = newest ? academicYearStartYearFor(newest.startDate) + 1 : academicYearStartYearFor(today);

  return { ok: true, startYear, year: academicYearBounds(startYear), terms: termsFor(startYear) };
}

/**
 * Where making a term current takes the school: within its current year, on
 * to a later year, or back to an earlier one, which is refused (a year's
 * classes, posts and student numbers belong to it, and going back would put
 * the school on a year it has finished with).
 */
export function termMove(
  currentYear: { id: string; startDate: Date } | null,
  targetYear: { id: string; startDate: Date },
): "same-year" | "later-year" | "earlier-year" {
  if (!currentYear || currentYear.id === targetYear.id) return "same-year";
  return targetYear.startDate > currentYear.startDate ? "later-year" : "earlier-year";
}

/** "18 Dec 2026", for messages; dates are UTC midnight, so read in UTC. */
function day(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Whether new dates for a term fit its year (Settings, 2026-11-09): it ends no
 * earlier than it starts, stays inside its academic year, and keeps its place
 * among the other terms: after the one before it, before the one after it.
 * Holidays between terms are allowed (the user's decision), so a term need
 * not touch its neighbours. Null when the dates fit, else the reason.
 */
export function termDatesProblem(
  term: { id: string; name: string; sequence: number },
  dates: { startDate: Date; endDate: Date },
  year: { name: string; startDate: Date; endDate: Date },
  otherTerms: { id: string; name: string; sequence: number; startDate: Date; endDate: Date }[],
): string | null {
  if (dates.endDate < dates.startDate) {
    return "The end must be on or after the start.";
  }

  if (dates.startDate < year.startDate || dates.endDate > year.endDate) {
    return `${term.name} must fall within ${year.name} (${day(year.startDate)} – ${day(year.endDate)}).`;
  }

  const others = otherTerms.filter((other) => other.id !== term.id);
  const before = others
    .filter((other) => other.sequence < term.sequence)
    .sort((a, b) => b.sequence - a.sequence)[0];
  const after = others
    .filter((other) => other.sequence > term.sequence)
    .sort((a, b) => a.sequence - b.sequence)[0];

  if (before && dates.startDate <= before.endDate) {
    return `${term.name} must start after ${before.name} ends (${day(before.endDate)}).`;
  }

  if (after && dates.endDate >= after.startDate) {
    return `${term.name} must end before ${after.name} starts (${day(after.startDate)}).`;
  }

  return null;
}

/**
 * Whether new dates still cover what is already recorded in the term:
 * discipline records and staff attendance carry the term they were recorded
 * in, so dates that leave one outside would misfile it. Null when covered.
 */
export function recordsOutsideProblem(
  termName: string,
  dates: { startDate: Date; endDate: Date },
  recorded: { first: Date; last: Date } | null,
): string | null {
  if (!recorded || (recorded.first >= dates.startDate && recorded.last <= dates.endDate)) {
    return null;
  }

  const span =
    recorded.first.getTime() === recorded.last.getTime()
      ? `on ${day(recorded.first)}`
      : `from ${day(recorded.first)} to ${day(recorded.last)}`;

  return `${termName} has discipline or attendance records ${span}. Its dates must still cover them.`;
}

/** The term containing `date`, or null when it falls outside the year. */
export function termContaining(
  terms: TermShape[],
  date: Date,
): TermShape | null {
  return (
    terms.find((term) => date >= term.startDate && date <= term.endDate) ?? null
  );
}
