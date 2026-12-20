import "server-only";

import { nextAcademicYear } from "@/lib/academic-year";
import { prisma } from "@/lib/db";

/**
 * Reads for the Settings page (2026-11-09). Filtered on the school the caller
 * was authorised for.
 */

export type CalendarTerm = {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  isCurrent: boolean;
};

export type CalendarYear = {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  isCurrent: boolean;
  /** Classes set up for the year: a year with none is worth a warning. */
  classCount: number;
  terms: CalendarTerm[];
  /** Earlier than the current year: shown, but no term can be made current. */
  isPast: boolean;
};

export type SchoolCalendar = {
  /** Newest first. */
  years: CalendarYear[];
  /** What "Create next academic year" would make, or why it cannot yet. */
  next: { ok: true; name: string; terms: CalendarTerm[] } | { ok: false; reason: string };
};

export async function getSchoolCalendar(schoolId: string, today: Date = new Date()): Promise<SchoolCalendar> {
  const rows = await prisma.academicYear.findMany({
    where: { schoolId },
    orderBy: { startDate: "desc" },
    select: {
      id: true,
      name: true,
      startDate: true,
      endDate: true,
      isCurrent: true,
      _count: { select: { classes: true } },
      terms: {
        orderBy: { sequence: "asc" },
        select: { id: true, name: true, startDate: true, endDate: true, isCurrent: true },
      },
    },
  });

  const current = rows.find((year) => year.isCurrent) ?? null;

  const years = rows.map(
    (year): CalendarYear => ({
      id: year.id,
      name: year.name,
      startDate: year.startDate,
      endDate: year.endDate,
      isCurrent: year.isCurrent,
      classCount: year._count.classes,
      terms: year.terms,
      isPast: current !== null && year.startDate < current.startDate,
    }),
  );

  const plan = nextAcademicYear(rows, current?.id ?? null, today);

  return {
    years,
    next: plan.ok
      ? {
          ok: true,
          name: plan.year.name,
          terms: plan.terms.map((term) => ({ id: `new-${term.sequence}`, ...term, isCurrent: false })),
        }
      : { ok: false, reason: plan.error },
  };
}

/** Who last saved the school's profile in Settings, if anyone has. */
export async function getProfileEditor(schoolId: string) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { updatedBy: { select: { name: true } } },
  });
  return school?.updatedBy?.name ?? null;
}
