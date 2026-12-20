// Relative imports, no server-only: unit tests and prisma/verify-trades.mts load
// this under plain node.
import type { ModuleKind } from "./generated/prisma/enums.ts";

/**
 * Which subjects a class takes (TVET trades, 2026-12-09): those of its level
 * that have no trade, plus those of its own trade. In General Education, and
 * at TVET levels without trades, no subject and no class has a trade, so this
 * is simply "the subjects of its level", as before.
 *
 * Every read or check that asks "is this subject the class's?" goes through
 * here, so results, report cards, mark sheets, marks access, the timetable
 * and teaching posts never disagree.
 */

export type ClassForModules = { level: string; tradeId: string | null };

/**
 * The Prisma `where` for a class's subjects. Uses AND, so a caller may still
 * add its own OR (as `classSubjectsWhere` does for active-or-marked).
 */
export function classModulesWhere(schoolId: string, physicalClass: ClassForModules) {
  return {
    schoolId,
    level: physicalClass.level,
    AND: [
      physicalClass.tradeId
        ? { OR: [{ tradeId: null }, { tradeId: physicalClass.tradeId }] }
        : { tradeId: null },
    ],
  };
}

/** The same rule for one subject already loaded. */
export function moduleFitsClass(
  subject: { level: string; tradeId: string | null },
  physicalClass: ClassForModules,
) {
  return (
    subject.level === physicalClass.level &&
    (subject.tradeId === null || subject.tradeId === physicalClass.tradeId)
  );
}

/**
 * A shared module's teachers (2026-12-15). A trade may have its own teacher
 * for it; every other trade, and a level with no trade, has the module's
 * teacher with no trade, if any. Whoever asks "who teaches this module in this
 * class?" goes through these, so marks access, the marks pages and the
 * timetable never disagree.
 */

/** The `SubjectTeacher` rows that can concern a class: its trade's, and those with no trade. */
export function classTeachersWhere(physicalClass: { tradeId: string | null }) {
  return physicalClass.tradeId
    ? { OR: [{ tradeId: null }, { tradeId: physicalClass.tradeId }] }
    : { tradeId: null };
}

/** Of one module's current teachers, the one for a class of `tradeId`. */
export function teacherForTrade<Row extends { tradeId: string | null }>(
  rows: readonly Row[],
  tradeId: string | null,
): Row | null {
  const own = tradeId ? rows.find((row) => row.tradeId === tradeId) : undefined;
  return own ?? rows.find((row) => row.tradeId === null) ?? null;
}

/** The modules `staffMemberId` teaches to a class of `tradeId`, from all its modules' current teachers. */
export function modulesTaughtBy(
  rows: readonly { subjectId: string; tradeId: string | null; staffMemberId: string }[],
  tradeId: string | null,
  staffMemberId: string,
): string[] {
  const bySubject = Map.groupBy(rows, (row) => row.subjectId);
  return [...bySubject]
    .filter(([, teachers]) => teacherForTrade(teachers, tradeId)?.staffMemberId === staffMemberId)
    .map(([subjectId]) => subjectId);
}

/** A module's teachers in words, a line for each: just the name when no trade has its own. */
export function teacherLines(module: {
  teacher: { name: string } | null;
  tradeTeachers: readonly { trade: { name: string }; teacher: { name: string } }[];
}): string[] {
  const own = module.tradeTeachers.map((row) => `${row.trade.name}: ${row.teacher.name}`);
  if (!module.teacher) return own;
  return own.length === 0 ? [module.teacher.name] : [...own, `Every other trade: ${module.teacher.name}`];
}

/** The module form's field for a trade's own teacher is this and the trade's id. */
export const TRADE_TEACHER_FIELD = "tradeTeacher:";

/** The trades' teachers a module form gives; null takes a trade's own teacher off. */
export function readTradeTeachers(values: Record<string, unknown>) {
  return Object.entries(values)
    .filter(([name]) => name.startsWith(TRADE_TEACHER_FIELD) && name.length > TRADE_TEACHER_FIELD.length)
    .map(([name, value]) => ({
      tradeId: name.slice(TRADE_TEACHER_FIELD.length),
      staffMemberId: typeof value === "string" && value.trim() ? value.trim() : null,
    }));
}

export const MODULE_KINDS = ["COMPLEMENTARY", "GENERAL", "SPECIFIC"] as const satisfies readonly ModuleKind[];

export const MODULE_KIND_LABEL: Record<ModuleKind, string> = {
  COMPLEMENTARY: "Complementary",
  GENERAL: "General",
  SPECIFIC: "Specific",
};

/** A module's weight (its maximum marks): RTB credits times 10. */
export function moduleWeight(credits: number) {
  return credits * 10;
}

/**
 * The order the level page lists modules in: complementary first, then
 * general, then specific; modules with no kind (added before trades) last.
 */
export function moduleKindRank(kind: ModuleKind | null) {
  return kind === null ? MODULE_KINDS.length : MODULE_KINDS.indexOf(kind);
}
