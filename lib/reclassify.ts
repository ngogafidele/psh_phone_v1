// Relative imports, and the Prisma client passed in, so prisma/verify-reclassify.mts
// can run this exact code under plain node (the broadcast.ts pattern).
import {
  TVET_LEVELS,
  levelsForSchool,
  sectionForLevel,
  type SchoolLevels,
} from "./academic-levels.ts";
import { TRANSACTION_OPTIONS } from "./constants.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";

/**
 * Changing a school's classification, and deleting what no longer fits it.
 *
 * The classification decides which levels exist. A class or a subject at a
 * level the new classification does not offer cannot stay, so they are
 * deleted — a decision taken on 2026-10-19, knowing what it costs: deleting a
 * class also deletes, through the database's ON DELETE CASCADE, every
 * enrolment in it (current and past) and every teaching post for it. A subject
 * belongs to one level since 2026-10-25, so it goes with its level, and so do
 * teaching posts for it and its teachers on the level, current and ended
 * (which RESTRICT would otherwise refuse). Marks go too (2026-10-26): the mark
 * sheets of those classes or subjects, with their tests and every mark on
 * them, counted in what is confirmed.
 * A TVET school's trades (2026-12-09) go too when it stops teaching TVET
 * levels: only the classes and modules of those levels could name them, and
 * those are deleted with their levels.
 * Students, their discipline records and permissions are kept; the students
 * simply show as "Not enrolled". Classes at levels still offered are kept,
 * with their section brought up to date.
 *
 * Nothing is deleted unless the person asking has seen exactly what will go:
 * when anything would be, the first call returns the counts instead, and the
 * change is made only by a call carrying the school's name and those same
 * counts. If the counts moved in between (someone enrolled a student, or the
 * choice was changed), it asks again.
 */

export type ReclassifyImpact = {
  /** Classes at levels the new classification does not offer. */
  classes: number;
  /** Enrolments in those classes, current and ended. */
  enrollments: number;
  /**
   * Teaching posts for those classes or those subjects, and those subjects'
   * teachers on their level, current and ended.
   */
  assignments: number;
  /** Subjects at levels no longer offered. */
  subjects: number;
  /** Students' marks on the mark sheets of those classes or subjects. */
  marks: number;
  /** A TVET school's trades, when it no longer offers TVET levels. */
  trades: number;
};

export type ReclassifyOutcome =
  | { ok: true; schoolId: string; schoolName: string; deleted: ReclassifyImpact }
  | { ok: false; reason: "not-found" }
  | { ok: false; reason: "confirm"; schoolName: string; impact: ReclassifyImpact };

/** What a confirmation must repeat, so a stale one is never acted on. */
export function impactKey(impact: ReclassifyImpact) {
  return [
    impact.classes,
    impact.enrollments,
    impact.assignments,
    impact.subjects,
    impact.marks,
    impact.trades,
  ].join(",");
}

export function deletesAnything(impact: ReclassifyImpact) {
  return Object.values(impact).some((count) => count > 0);
}

/** Typed confirmation: the school's name, ignoring case and outer spaces. */
export function confirmsName(typed: string | undefined, schoolName: string) {
  return (typed ?? "").trim().toLowerCase() === schoolName.trim().toLowerCase();
}

export async function reclassifySchool(
  db: PrismaClient,
  request: {
    schoolId: string;
    classification: SchoolLevels;
    /** Absent on the first call; the school's name once the person confirmed. */
    confirmName?: string;
    /** `impactKey` of the counts the person was shown. */
    confirmedImpact?: string;
  },
): Promise<ReclassifyOutcome> {
  const offered = levelsForSchool(request.classification);

  return db.$transaction(async (tx) => {
    // Creating a class takes a key-share lock on this row through its foreign
    // key, so none can appear while the impact is counted and acted on.
    const locked = await tx.$queryRaw<{ id: string; name: string }[]>`
      SELECT "id", "name" FROM "School" WHERE "id" = ${request.schoolId} FOR UPDATE`;
    const school = locked[0];

    if (!school) {
      return { ok: false as const, reason: "not-found" as const };
    }

    const doomed = await tx.physicalClass.findMany({
      where: { schoolId: school.id, level: { notIn: offered } },
      select: { id: true },
    });
    const doomedIds = doomed.map((row) => row.id);

    const doomedSubjects = await tx.subject.findMany({
      where: { schoolId: school.id, level: { notIn: offered } },
      select: { id: true },
    });
    const doomedSubjectIds = doomedSubjects.map((row) => row.id);

    // A post for a doomed class and a doomed subject is counted once.
    const doomedPosts = {
      schoolId: school.id,
      OR: [{ classId: { in: doomedIds } }, { subjectId: { in: doomedSubjectIds } }],
    };

    const doomedSubjectTeachers = { schoolId: school.id, subjectId: { in: doomedSubjectIds } };

    // A sheet of a doomed class or a doomed subject, counted once.
    const doomedSheets = {
      schoolId: school.id,
      OR: [{ classId: { in: doomedIds } }, { subjectId: { in: doomedSubjectIds } }],
    };

    // Trades belong to TVET levels alone.
    const keepsTrades = offered.some((level) => TVET_LEVELS.includes(level));

    const [enrollments, posts, subjectTeachers, marks, trades] = await Promise.all([
      tx.studentClassEnrollment.count({ where: { schoolId: school.id, classId: { in: doomedIds } } }),
      tx.staffAssignment.count({ where: doomedPosts }),
      tx.subjectTeacher.count({ where: doomedSubjectTeachers }),
      tx.mark.count({ where: { schoolId: school.id, assessment: { sheet: doomedSheets } } }),
      keepsTrades ? 0 : tx.trade.count({ where: { schoolId: school.id } }),
    ]);

    const impact: ReclassifyImpact = {
      classes: doomedIds.length,
      enrollments,
      assignments: posts + subjectTeachers,
      subjects: doomedSubjectIds.length,
      marks,
      trades,
    };

    if (
      deletesAnything(impact) &&
      (!confirmsName(request.confirmName, school.name) ||
        request.confirmedImpact !== impactKey(impact))
    ) {
      return { ok: false as const, reason: "confirm" as const, schoolName: school.name, impact };
    }

    // Posts, subject teachers and mark sheets first: each would RESTRICT a
    // subject's deletion. A sheet's tests and marks go with it, and enrolments
    // with their class (ON DELETE CASCADE).
    await tx.staffAssignment.deleteMany({ where: doomedPosts });
    await tx.subjectTeacher.deleteMany({ where: doomedSubjectTeachers });
    await tx.markSheet.deleteMany({ where: doomedSheets });
    await tx.physicalClass.deleteMany({ where: { schoolId: school.id, id: { in: doomedIds } } });
    await tx.subject.deleteMany({ where: { schoolId: school.id, id: { in: doomedSubjectIds } } });
    if (!keepsTrades) {
      await tx.trade.deleteMany({ where: { schoolId: school.id } });
    }

    // A kept class's section depends on how many sections the school now runs.
    const keptLevels = await tx.physicalClass.findMany({
      where: { schoolId: school.id },
      distinct: ["level"],
      select: { level: true },
    });

    for (const { level } of keptLevels) {
      await tx.physicalClass.updateMany({
        where: { schoolId: school.id, level },
        data: { section: sectionForLevel(level, request.classification) },
      });
    }

    await tx.school.update({ where: { id: school.id }, data: request.classification });

    return { ok: true as const, schoolId: school.id, schoolName: school.name, deleted: impact };
  }, TRANSACTION_OPTIONS);
}
