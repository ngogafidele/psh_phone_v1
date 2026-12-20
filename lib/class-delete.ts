// Relative imports, and the Prisma client passed in, so prisma/verify-class-delete.mts
// can run this exact code under plain node (the reclassify.ts pattern).
import { TRANSACTION_OPTIONS } from "./constants.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { confirmsName } from "./reclassify.ts";

/**
 * Deleting a class (a TVET school's "level") for good (2026-12-11).
 *
 * Only a class of the current school year, or of a later one already made: a
 * finished year's classes hold its results and report cards, so they stay.
 *
 * Everything that belongs to the class goes with it, through the database's
 * ON DELETE CASCADE: every enrolment (current and ended), its mark sheets with
 * their tests and marks, its report-card remarks and decisions (term and
 * year), TVET re-assessments, teaching posts for it and its timetable lessons,
 * and its whole-class discipline entries. The students are kept and show as
 * Not enrolled; their discipline records and points are kept too (a record of
 * a whole-class entry only loses the link to it, ON DELETE SET NULL). Subjects,
 * staff and trades are untouched.
 *
 * Nothing is deleted until the person asking has seen exactly what will go:
 * the first call returns the counts, and the delete is made only by a call
 * carrying the class's name and those same counts. If the counts moved in
 * between (someone enrolled a student or entered a mark), it asks again.
 */

export type ClassDeleteImpact = {
  /** Students enrolled in the class now; kept, they show as Not enrolled. */
  students: number;
  /** Enrolments that ended (students who moved or were dropped). */
  pastEnrollments: number;
  /** Students' marks on the class's mark sheets. */
  marks: number;
  /** Report-card remarks, comments and decisions, term and year. */
  reportNotes: number;
  /** TVET re-assessments in the class. */
  reassessments: number;
  /** Teaching posts for the class, current and ended. */
  assignments: number;
  /** Timetable lessons of the class. */
  lessons: number;
  /** Whole-class discipline entries; the students' records are kept. */
  classDeductions: number;
};

export type ClassDeleteOutcome =
  | { ok: true; className: string; deleted: ClassDeleteImpact }
  | { ok: false; reason: "not-found" }
  | { ok: false; reason: "past-year"; className: string; yearName: string }
  | { ok: false; reason: "confirm"; className: string; yearName: string; impact: ClassDeleteImpact };

/** What a confirmation must repeat, so a stale one is never acted on. */
export function classImpactKey(impact: ClassDeleteImpact) {
  return [
    impact.students,
    impact.pastEnrollments,
    impact.marks,
    impact.reportNotes,
    impact.reassessments,
    impact.assignments,
    impact.lessons,
    impact.classDeductions,
  ].join(",");
}

/**
 * Whether a class of this year may be deleted: the current year, or one that
 * starts after it. With no current year at all, any year may.
 */
export function isDeletableYear(
  year: { isCurrent: boolean; startDate: Date },
  current: { startDate: Date } | null,
) {
  if (year.isCurrent || !current) return true;
  return year.startDate.getTime() > current.startDate.getTime();
}

export async function deleteClass(
  db: PrismaClient,
  request: {
    schoolId: string;
    classId: string;
    /** Absent on the first call; the class's name once the person confirmed. */
    confirmName?: string;
    /** `classImpactKey` of the counts the person was shown. */
    confirmedImpact?: string;
  },
): Promise<ClassDeleteOutcome> {
  return db.$transaction(async (tx) => {
    // Enrolling, posting, timetabling or opening a mark sheet takes a key-share
    // lock on this row through its foreign key, so none can appear while the
    // impact is counted and acted on. Scoped by school: another school's class
    // is not found.
    const locked = await tx.$queryRaw<{ id: string; name: string; academicYearId: string }[]>`
      SELECT "id", "name", "academicYearId" FROM "PhysicalClass"
      WHERE "id" = ${request.classId} AND "schoolId" = ${request.schoolId}
      FOR UPDATE`;
    const physicalClass = locked[0];

    if (!physicalClass) {
      return { ok: false as const, reason: "not-found" as const };
    }

    const schoolId = request.schoolId;
    const [year, current] = await Promise.all([
      tx.academicYear.findUniqueOrThrow({
        where: { id: physicalClass.academicYearId },
        select: { name: true, isCurrent: true, startDate: true },
      }),
      tx.academicYear.findFirst({ where: { schoolId, isCurrent: true }, select: { startDate: true } }),
    ]);

    if (!isDeletableYear(year, current)) {
      return {
        ok: false as const,
        reason: "past-year" as const,
        className: physicalClass.name,
        yearName: year.name,
      };
    }

    const ofClass = { schoolId, classId: physicalClass.id };

    const [students, pastEnrollments, marks, termNotes, yearNotes, reassessments, assignments, lessons, classDeductions] =
      await Promise.all([
        tx.studentClassEnrollment.count({ where: { ...ofClass, isActive: true } }),
        tx.studentClassEnrollment.count({ where: { ...ofClass, isActive: false } }),
        tx.mark.count({ where: { schoolId, assessment: { sheet: ofClass } } }),
        tx.termReportNote.count({ where: ofClass }),
        tx.yearReportNote.count({ where: ofClass }),
        tx.moduleReassessment.count({ where: ofClass }),
        tx.staffAssignment.count({ where: ofClass }),
        tx.timetableEntry.count({ where: ofClass }),
        tx.disciplineClassDeduction.count({ where: ofClass }),
      ]);

    const impact: ClassDeleteImpact = {
      students,
      pastEnrollments,
      marks,
      reportNotes: termNotes + yearNotes,
      reassessments,
      assignments,
      lessons,
      classDeductions,
    };

    // Always confirmed, even with nothing in it: the class itself goes.
    if (
      !confirmsName(request.confirmName, physicalClass.name) ||
      request.confirmedImpact !== classImpactKey(impact)
    ) {
      return {
        ok: false as const,
        reason: "confirm" as const,
        className: physicalClass.name,
        yearName: year.name,
        impact,
      };
    }

    // Everything above goes with the class (ON DELETE CASCADE).
    await tx.physicalClass.delete({ where: { id: physicalClass.id } });

    return { ok: true as const, className: physicalClass.name, deleted: impact };
  }, TRANSACTION_OPTIONS);
}
