// Pure: no Prisma, no "@/" imports, so the unit tests can load it under plain
// node. The list itself is lib/curriculum/rtb.ts (scripts/rtb-curriculum.mjs).

import {
  RTB_COMPLEMENTARY,
  RTB_TRADES,
  type RtbLevel,
  type RtbModule,
  type RtbTrade,
} from "./curriculum/rtb.ts";

/**
 * "Add from the RTB list" (TVET Studies stage 4, 2026-12-09): RTB's trades
 * and modules as a starting list a TVET school picks from. What a school adds
 * becomes its own ordinary modules, to edit, rename or switch off; the list
 * is never a limit.
 */

export const RTB_LEVELS: RtbLevel[] = [3, 4, 5];

/** A trade as the dialog's first select shows it: no modules, so it is small. */
export type RtbTradeIndex = { name: string; sector: string; code: string | null; levels: RtbLevel[] };

export function rtbTradeIndex(): RtbTradeIndex[] {
  return RTB_TRADES.map((trade) => ({
    name: trade.name,
    sector: trade.sector,
    code: trade.code,
    levels: RTB_LEVELS.filter((level) => (trade.levels[level]?.length ?? 0) > 0),
  }));
}

export function findRtbTrade(name: string): RtbTrade | null {
  return RTB_TRADES.find((trade) => trade.name === name) ?? null;
}

export function parseRtbLevel(value: string): RtbLevel | null {
  const level = Number(value);
  return RTB_LEVELS.includes(level as RtbLevel) ? (level as RtbLevel) : null;
}

/** The kind a module is added with. */
export type RtbKind = "COMPLEMENTARY" | "GENERAL" | "SPECIFIC";

/** One module offered for a trade's level, keyed for the form. */
export type RtbChoice = RtbModule & { key: string; kind: RtbKind };

/** "C:CCMEN402" for a complementary module, "T:SWDPR401" for the trade's own; by title when there is no code. */
export function choiceKey(kind: RtbKind, module: RtbModule) {
  return `${kind === "COMPLEMENTARY" ? "C" : "T"}:${module.code ?? `name:${module.name}`}`;
}

/** What RTB lists for a trade at a level: the level's complementary modules, then the trade's own. */
export function rtbChoices(trade: RtbTrade, level: RtbLevel): RtbChoice[] {
  return [
    ...RTB_COMPLEMENTARY[level].map((module) => ({ ...module, kind: "COMPLEMENTARY" as const })),
    ...(trade.levels[level] ?? []),
  ].map((module) => ({ ...module, key: choiceKey(module.kind, module) }));
}

const same = (a: string | null, b: string | null) =>
  a !== null && b !== null && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Whether the school already has the module: one of the same code or title
 * where it would go (the level, and the trade, or no trade for a
 * complementary module), switched off or not.
 */
export function alreadyAdded(module: RtbModule, existing: { code: string | null; name: string }[]) {
  return existing.some((known) => same(known.code, module.code) || same(known.name, module.name));
}

/** The school's trade for an RTB trade: the one of the same name, whatever its case. */
export function matchSchoolTrade<T extends { name: string }>(tradeName: string, schoolTrades: T[]): T | null {
  return schoolTrades.find((known) => same(known.name, tradeName)) ?? null;
}
