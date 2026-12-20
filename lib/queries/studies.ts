import "server-only";

import { prisma } from "@/lib/db";
import type { SchoolLevels } from "@/lib/academic-levels";
import { StaffStatus, type ModuleKind } from "@/lib/generated/prisma/enums";
import { moduleKindRank } from "@/lib/modules";
import { getPositionLabels } from "@/lib/queries/staff";
import { TEACHING_POSITIONS } from "@/lib/staff";
import { summariseLevels, type LevelSummary } from "@/lib/studies";

export type { LevelSummary } from "@/lib/studies";

export type LevelSubject = {
  id: string;
  name: string;
  code: string | null;
  /** Out of how many marks per term. */
  maxMarks: number;
  /** Periods a week it should have (Timetable); null for no target. */
  periodsPerWeek: number | null;
  isActive: boolean;
  /** Current teaching posts for this subject. */
  activeAssignments: number;
  /** Who teaches it at this level in the academic year asked about. */
  /** A shared TVET module's teacher wherever the trade has none of its own. */
  teacher: { id: string; name: string } | null;
  /** The trades with a teacher of their own for this shared module, by name. */
  tradeTeachers: { trade: { id: string; name: string }; teacher: { id: string; name: string } }[];
  /** TVET modules only (2026-12-09); null elsewhere. */
  trade: { id: string; name: string } | null;
  kind: ModuleKind | null;
  credits: number | null;
};

/** A TVET school's trade, with how many levels (classes) and modules use it. */
export type TradeRow = {
  id: string;
  name: string;
  sector: string;
  code: string | null;
  isActive: boolean;
  /** Levels (classes) of the academic year asked about. */
  classes: number;
  modules: number;
};

/** A staff member who can be chosen as a subject's teacher. */
export type TeacherOption = { id: string; name: string; position: string };

/**
 * Every level the school offers, with how many active subjects it has.
 * Scoped by the school the caller was authorised for, never a request value.
 */
export async function listLevelSummaries(
  school: SchoolLevels & { id: string },
): Promise<LevelSummary[]> {
  const counts = await prisma.subject.groupBy({
    by: ["level"],
    where: { schoolId: school.id, isActive: true },
    _count: { _all: true },
  });

  return summariseLevels(
    counts.map((row) => ({ level: row.level, subjects: row._count._all })),
    school,
  );
}

/**
 * One level's subjects, active ones first, then by name, each with its current
 * teacher for `academicYearId` (none when the school has no academic year).
 * At TVET, modules come complementary, general, then specific, each kind's
 * shared modules before those of a trade, trades by name.
 */
export async function listLevelSubjects(
  schoolId: string,
  level: string,
  academicYearId: string | null,
): Promise<LevelSubject[]> {
  const subjects = await prisma.subject.findMany({
    where: { schoolId, level },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      code: true,
      maxMarks: true,
      periodsPerWeek: true,
      isActive: true,
      kind: true,
      credits: true,
      trade: { select: { id: true, name: true } },
      _count: { select: { assignments: { where: { isActive: true } } } },
      teachers: {
        // No year, no teacher: an id that matches nothing. Deleting a staff
        // member ends their rows; a deleted one is left out all the same.
        where: {
          isActive: true,
          academicYearId: academicYearId ?? "",
          staffMember: { deletedAt: null },
        },
        select: {
          trade: { select: { id: true, name: true } },
          staffMember: { select: { id: true, name: true } },
        },
      },
    },
  });

  const rows = subjects.map((subject) => ({
    id: subject.id,
    name: subject.name,
    code: subject.code,
    maxMarks: subject.maxMarks,
    periodsPerWeek: subject.periodsPerWeek,
    isActive: subject.isActive,
    activeAssignments: subject._count.assignments,
    teacher: subject.teachers.find((row) => row.trade === null)?.staffMember ?? null,
    tradeTeachers: subject.teachers
      .flatMap((row) => (row.trade ? [{ trade: row.trade, teacher: row.staffMember }] : []))
      .sort((a, b) => a.trade.name.localeCompare(b.trade.name)),
    trade: subject.trade,
    kind: subject.kind,
    credits: subject.credits,
  }));

  // Stable: within a kind and trade, the database's active-then-name order.
  return rows.sort(
    (a, b) =>
      moduleKindRank(a.kind) - moduleKindRank(b.kind) ||
      (a.trade?.name ?? "").localeCompare(b.trade?.name ?? ""),
  );
}

/**
 * The school's trades, on ones first, by name, with the levels (classes) of
 * `academicYearId` and the modules that name each.
 */
export async function listTrades(schoolId: string, academicYearId: string | null): Promise<TradeRow[]> {
  const trades = await prisma.trade.findMany({
    where: { schoolId },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      sector: true,
      code: true,
      isActive: true,
      _count: {
        select: {
          classes: { where: { academicYearId: academicYearId ?? "" } },
          modules: true,
        },
      },
    },
  });

  return trades.map((trade) => ({
    id: trade.id,
    name: trade.name,
    sector: trade.sector,
    code: trade.code,
    isActive: trade.isActive,
    classes: trade._count.classes,
    modules: trade._count.modules,
  }));
}

/** The trades that can be chosen for a level (class) or module: on ones. */
export async function listTradeOptions(schoolId: string) {
  return prisma.trade.findMany({
    where: { schoolId, isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

/**
 * Who can be chosen as a subject's teacher: teaching staff still in post, by
 * name. The same rule as `canTeachSubjects`, which the actions apply.
 */
export async function listTeacherOptions(schoolId: string): Promise<TeacherOption[]> {
  const labels = await getPositionLabels(schoolId);
  const staff = await prisma.staffMember.findMany({
    where: {
      schoolId,
      deletedAt: null,
      position: { in: [...TEACHING_POSITIONS] },
      status: { in: [StaffStatus.ACTIVE, StaffStatus.ON_LEAVE] },
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, position: true },
  });

  return staff.map((member) => ({
    id: member.id,
    name: member.name,
    position: labels[member.position],
  }));
}
