// Relative imports so the unit tests can load this under plain node; the
// queries in lib/queries/studies.ts build on it.
import { levelsForSchool, type SchoolLevels } from "./academic-levels.ts";

/**
 * Pure Studies arithmetic: level ordering and subjects per level, derived from
 * the subjects rather than stored, so they cannot drift from them.
 */

export type LevelSummary = {
  level: string;
  /** Active subjects at this level. */
  subjects: number;
};

/** Sorts level names into the order the school offers them; unknown last. */
export function levelOrder(school: SchoolLevels) {
  const order = levelsForSchool(school);
  const rank = (level: string) => {
    const index = order.indexOf(level);
    return index === -1 ? order.length : index;
  };

  return (a: string, b: string) => rank(a) - rank(b) || a.localeCompare(b);
}

/**
 * Each level the school offers with its count of active subjects, from counts
 * per level such as a grouped query returns. A level with none shows 0, and a
 * count for a level the school does not offer is left out.
 */
export function summariseLevels(
  counts: { level: string; subjects: number }[],
  school: SchoolLevels,
): LevelSummary[] {
  return levelsForSchool(school).map((level) => ({
    level,
    subjects: counts.find((entry) => entry.level === level)?.subjects ?? 0,
  }));
}
