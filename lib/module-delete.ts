// Relative imports, and the Prisma client passed in, so prisma/verify-module-delete.mts
// can run this exact code under plain node (the trade-delete.ts pattern).
import { TRANSACTION_OPTIONS } from "./constants.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { confirmsName } from "./reclassify.ts";

/**
 * Deleting one TVET module (2026-12-16), beyond switching it off, and only
 * while it has no marks (the user's rule): no learner's mark on any of its
 * mark sheets, in any class or year, and no re-assessment. A module with marks
 * can only be switched off, so no result is ever lost by a delete.
 *
 * With it go what would otherwise refuse the delete (RESTRICT): its mark
 * sheets with their tests (empty, by the rule), its teachers on the level and
 * per trade, and its teaching posts, current and ended. Its timetable lessons
 * go through ON DELETE CASCADE. Nothing else is touched.
 *
 * As with a trade, nothing is deleted until the person asking has seen what
 * will go: the first call returns the counts, and only a call carrying the
 * module's name and those same counts deletes. If the counts moved in between,
 * it asks again; if a mark arrived, it refuses.
 */

export type ModuleDeleteImpact = {
  /** Its mark sheets, in every class and term (each without marks). */
  sheets: number;
  /** Tests on those sheets. */
  tests: number;
  /** Its teaching posts and its teachers on the level or per trade, current and ended. */
  assignments: number;
  /** Its timetable lessons. */
  lessons: number;
};

export type ModuleDeleteOutcome =
  | { ok: true; moduleName: string; deleted: ModuleDeleteImpact }
  | { ok: false; reason: "not-found" }
  | { ok: false; reason: "has-marks"; moduleName: string; marks: number; reassessments: number }
  | { ok: false; reason: "confirm"; moduleName: string; impact: ModuleDeleteImpact };

/** What a confirmation must repeat, so a stale one is never acted on. */
export function moduleImpactKey(impact: ModuleDeleteImpact) {
  return [impact.sheets, impact.tests, impact.assignments, impact.lessons].join(",");
}

export async function deleteModule(
  db: PrismaClient,
  request: {
    schoolId: string;
    subjectId: string;
    /** Absent on the first call; the module's name once the person confirmed. */
    confirmName?: string;
    /** `moduleImpactKey` of the counts the person was shown. */
    confirmedImpact?: string;
  },
): Promise<ModuleDeleteOutcome> {
  return db.$transaction(async (tx) => {
    const schoolId = request.schoolId;

    // A new sheet, post, teacher, lesson or re-assessment for the module takes
    // a key-share lock on this row through its foreign key, so none can appear
    // while it is counted and deleted. Scoped by school: another school's
    // module is not found.
    const locked = await tx.$queryRaw<{ id: string; name: string }[]>`
      SELECT "id", "name" FROM "Subject"
      WHERE "id" = ${request.subjectId} AND "schoolId" = ${schoolId}
      FOR UPDATE`;
    const subject = locked[0];

    if (!subject) {
      return { ok: false as const, reason: "not-found" as const };
    }

    // A mark points at a test, and a test at a sheet, not at the module: lock
    // those rows too, so no mark (or test) can be added to them meanwhile.
    await tx.$queryRaw`
      SELECT "id" FROM "MarkSheet"
      WHERE "subjectId" = ${subject.id} AND "schoolId" = ${schoolId}
      FOR UPDATE`;
    await tx.$queryRaw`
      SELECT a."id" FROM "Assessment" a
      JOIN "MarkSheet" s ON s."id" = a."sheetId"
      WHERE s."subjectId" = ${subject.id} AND s."schoolId" = ${schoolId}
      FOR UPDATE OF a`;

    const ofModule = { schoolId, subjectId: subject.id };

    const [marks, reassessments] = await Promise.all([
      tx.mark.count({ where: { schoolId, assessment: { sheet: ofModule } } }),
      tx.moduleReassessment.count({ where: ofModule }),
    ]);

    if (marks > 0 || reassessments > 0) {
      return { ok: false as const, reason: "has-marks" as const, moduleName: subject.name, marks, reassessments };
    }

    const [sheets, tests, posts, teachers, lessons] = await Promise.all([
      tx.markSheet.count({ where: ofModule }),
      tx.assessment.count({ where: { schoolId, sheet: ofModule } }),
      tx.staffAssignment.count({ where: ofModule }),
      tx.subjectTeacher.count({ where: ofModule }),
      tx.timetableEntry.count({ where: ofModule }),
    ]);

    const impact: ModuleDeleteImpact = { sheets, tests, assignments: posts + teachers, lessons };

    // Always confirmed, even with nothing else to go: the module itself goes.
    if (!confirmsName(request.confirmName, subject.name) || request.confirmedImpact !== moduleImpactKey(impact)) {
      return { ok: false as const, reason: "confirm" as const, moduleName: subject.name, impact };
    }

    // Each of these would RESTRICT the delete. A sheet's tests go with it;
    // lessons go with the module (ON DELETE CASCADE).
    await tx.staffAssignment.deleteMany({ where: ofModule });
    await tx.subjectTeacher.deleteMany({ where: ofModule });
    await tx.markSheet.deleteMany({ where: ofModule });
    await tx.subject.delete({ where: { id: subject.id } });

    return { ok: true as const, moduleName: subject.name, deleted: impact };
  }, TRANSACTION_OPTIONS);
}
