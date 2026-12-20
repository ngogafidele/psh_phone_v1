// Relative imports, and the Prisma client passed in, so prisma/verify-trade-delete.mts
// can run this exact code under plain node (the reclassify.ts pattern).
import { TRANSACTION_OPTIONS } from "./constants.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { confirmsName } from "./reclassify.ts";

/**
 * Deleting one of a TVET school's trades (2026-12-11), beyond switching it off.
 *
 * The trade goes with its own modules, every year's: a module of a deleted
 * trade cannot be left behind, since a module with no trade is shared by every
 * trade at its level. With the modules go their mark sheets (tests and every
 * mark on them), their re-assessments, their teaching posts and teachers on the
 * level, current and ended (RESTRICT would otherwise refuse), and their
 * timetable lessons (ON DELETE CASCADE). The trade's own teachers of shared
 * modules go too (2026-12-15); the modules stay. Levels (classes) that had the trade
 * are kept, with their students; the database's ON DELETE SET NULL takes the
 * trade off them. Shared modules, and other trades, are untouched.
 *
 * Nothing is deleted until the person asking has seen exactly what will go:
 * the first call returns the counts, and the delete is made only by a call
 * carrying the trade's name and those same counts. If the counts moved in
 * between (someone entered a mark, or added a module), it asks again.
 */

export type TradeDeleteImpact = {
  /** Levels (classes), of any year, that have the trade; they are kept. */
  levels: number;
  /** The trade's own modules, at every level. */
  modules: number;
  /** Teaching posts for those modules, their teachers, and the trade's own teachers of shared modules, current and ended. */
  assignments: number;
  /** Timetable lessons of those modules. */
  lessons: number;
  /** Students' marks on those modules' mark sheets. */
  marks: number;
  /** Re-assessments of those modules. */
  reassessments: number;
};

export type TradeDeleteOutcome =
  | { ok: true; tradeName: string; deleted: TradeDeleteImpact }
  | { ok: false; reason: "not-found" }
  | { ok: false; reason: "confirm"; tradeName: string; impact: TradeDeleteImpact };

/** What a confirmation must repeat, so a stale one is never acted on. */
export function tradeImpactKey(impact: TradeDeleteImpact) {
  return [
    impact.levels,
    impact.modules,
    impact.assignments,
    impact.lessons,
    impact.marks,
    impact.reassessments,
  ].join(",");
}

export async function deleteTrade(
  db: PrismaClient,
  request: {
    schoolId: string;
    tradeId: string;
    /** Absent on the first call; the trade's name once the person confirmed. */
    confirmName?: string;
    /** `tradeImpactKey` of the counts the person was shown. */
    confirmedImpact?: string;
  },
): Promise<TradeDeleteOutcome> {
  return db.$transaction(async (tx) => {
    // Naming the trade on a new level or module takes a key-share lock on this
    // row through its foreign key, so none can appear while the impact is
    // counted and acted on. Scoped by school: another school's trade is not found.
    const locked = await tx.$queryRaw<{ id: string; name: string }[]>`
      SELECT "id", "name" FROM "Trade"
      WHERE "id" = ${request.tradeId} AND "schoolId" = ${request.schoolId}
      FOR UPDATE`;
    const trade = locked[0];

    if (!trade) {
      return { ok: false as const, reason: "not-found" as const };
    }

    const schoolId = request.schoolId;
    const modules = await tx.subject.findMany({
      where: { schoolId, tradeId: trade.id },
      select: { id: true },
    });
    const moduleIds = modules.map((row) => row.id);

    const ofModules = { schoolId, subjectId: { in: moduleIds } };
    const teachersGoing = { schoolId, OR: [{ subjectId: { in: moduleIds } }, { tradeId: trade.id }] };

    const [levels, posts, teachers, lessons, marks, reassessments] = await Promise.all([
      tx.physicalClass.count({ where: { schoolId, tradeId: trade.id } }),
      tx.staffAssignment.count({ where: ofModules }),
      tx.subjectTeacher.count({ where: teachersGoing }),
      tx.timetableEntry.count({ where: ofModules }),
      tx.mark.count({ where: { schoolId, assessment: { sheet: ofModules } } }),
      tx.moduleReassessment.count({ where: ofModules }),
    ]);

    const impact: TradeDeleteImpact = {
      levels,
      modules: moduleIds.length,
      assignments: posts + teachers,
      lessons,
      marks,
      reassessments,
    };

    // Always confirmed, even with nothing else to go: the trade itself goes.
    if (
      !confirmsName(request.confirmName, trade.name) ||
      request.confirmedImpact !== tradeImpactKey(impact)
    ) {
      return { ok: false as const, reason: "confirm" as const, tradeName: trade.name, impact };
    }

    // Each of these would RESTRICT a module's deletion. A sheet's tests and
    // marks go with it; lessons go with their module (ON DELETE CASCADE).
    await tx.staffAssignment.deleteMany({ where: ofModules });
    await tx.subjectTeacher.deleteMany({ where: teachersGoing });
    await tx.markSheet.deleteMany({ where: ofModules });
    await tx.moduleReassessment.deleteMany({ where: ofModules });
    await tx.subject.deleteMany({ where: { schoolId, id: { in: moduleIds } } });
    // Levels lose the trade through ON DELETE SET NULL.
    await tx.trade.delete({ where: { id: trade.id } });

    return { ok: true as const, tradeName: trade.name, deleted: impact };
  }, TRANSACTION_OPTIONS);
}
