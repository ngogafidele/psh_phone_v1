import "server-only";

import { cache } from "react";

import { prisma } from "@/lib/db";
import type { AcademicYear, Term } from "@/lib/generated/prisma/client";

/**
 * The school's current academic year and term.
 *
 * `isCurrent` is the school's own declaration rather than something inferred
 * from today's date, so a school can roll over its term on its own schedule.
 * Both fall back to the most recent record, so a school that has not flagged
 * anything still renders instead of breaking.
 *
 * Deduped per request: the header, the sidebar and the page body all need this.
 */

export type AcademicContext = {
  academicYear: AcademicYear | null;
  term: Term | null;
};

export const getAcademicContext = cache(
  async (schoolId: string): Promise<AcademicContext> => {
    const [academicYear, term] = await Promise.all([
      prisma.academicYear
        .findFirst({
          where: { schoolId, isCurrent: true },
        })
        .then(
          (found) =>
            found ??
            prisma.academicYear.findFirst({
              where: { schoolId },
              orderBy: { startDate: "desc" },
            }),
        ),

      prisma.term
        .findFirst({
          where: { schoolId, isCurrent: true },
        })
        .then(
          (found) =>
            found ??
            prisma.term.findFirst({
              where: { schoolId },
              orderBy: [{ startDate: "desc" }],
            }),
        ),
    ]);

    return { academicYear, term };
  },
);

/** All terms in the school's current academic year, in sequence order. */
export async function listTermsForSchool(schoolId: string) {
  const { academicYear } = await getAcademicContext(schoolId);

  return prisma.term.findMany({
    where: {
      schoolId,
      ...(academicYear ? { academicYearId: academicYear.id } : {}),
    },
    orderBy: { sequence: "asc" },
    select: { id: true, name: true, isCurrent: true },
  });
}

/**
 * The school's academic years, newest first: the choices for a class's year,
 * on the class list and on a class's page.
 */
export async function listAcademicYears(schoolId: string) {
  return prisma.academicYear.findMany({
    where: { schoolId },
    orderBy: { startDate: "desc" },
    select: { id: true, name: true },
  });
}
