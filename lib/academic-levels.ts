// Relative rather than the "@/" alias so this pure-logic module can also be
// imported by the verification script, which runs under plain node without
// the bundler's path mapping.
import {
  SchoolCategory,
  SchoolSection,
  SchoolType,
} from "./generated/prisma/enums.ts";

/**
 * Which class levels a school can actually offer.
 *
 * A primary school has no Senior 4, a secondary school has no Primary 3, and a
 * TVET school teaches Levels 3-5 rather than either. Deriving the options from
 * the school's classification means the Create Class form cannot produce a
 * class that makes no sense for that school — enforced on the server as well
 * as offered in the UI.
 *
 * The names here are also the only ones the database accepts for a subject's
 * level (CHECK Subject_level_check); a new level needs a migration.
 */

export const NURSERY_LEVELS = [1, 2, 3].map((n) => `Nursery ${n}`);
export const PRIMARY_LEVELS = [1, 2, 3, 4, 5, 6].map((n) => `Primary ${n}`);
export const SECONDARY_LEVELS = [1, 2, 3, 4, 5, 6].map((n) => `Senior ${n}`);
/** RTQF levels taught by a Technical Secondary School. */
export const TVET_LEVELS = [3, 4, 5].map((n) => `Level ${n}`);

/** What decides a school's levels: the three classification fields. */
export type SchoolLevels = {
  category: SchoolCategory;
  type: SchoolType | null;
  hasNursery: boolean;
};

/** The General Education sections a school runs, youngest first; none for TVET. */
export function sectionsOf(school: SchoolLevels): SchoolSection[] {
  if (school.category === SchoolCategory.TVET) {
    return [];
  }

  const sections: SchoolSection[] = [];

  if (school.hasNursery) sections.push(SchoolSection.NURSERY);
  if (school.type === SchoolType.PRIMARY || school.type === SchoolType.PRIMARY_AND_SECONDARY) {
    sections.push(SchoolSection.PRIMARY);
  }
  if (school.type === SchoolType.SECONDARY || school.type === SchoolType.PRIMARY_AND_SECONDARY) {
    sections.push(SchoolSection.SECONDARY);
  }

  return sections;
}

const SECTION_LEVELS: Record<SchoolSection, string[]> = {
  [SchoolSection.NURSERY]: NURSERY_LEVELS,
  [SchoolSection.PRIMARY]: PRIMARY_LEVELS,
  [SchoolSection.SECONDARY]: SECONDARY_LEVELS,
};

/** Every level the school offers, in teaching order. */
export function levelsForSchool(school: SchoolLevels): string[] {
  if (school.category === SchoolCategory.TVET) {
    return TVET_LEVELS;
  }

  return sectionsOf(school).flatMap((section) => SECTION_LEVELS[section]);
}

export function isLevelOffered(level: string, school: SchoolLevels) {
  return levelsForSchool(school).includes(level);
}

/** "Primary 1" -> "primary-1", for a level's place in a URL. */
export function levelSlug(level: string) {
  return level.toLowerCase().replace(" ", "-");
}

/**
 * The level a URL segment names, if this school offers it; null otherwise, so
 * a level the school does not teach is simply not found.
 */
export function levelFromSlug(slug: string, school: SchoolLevels): string | null {
  return levelsForSchool(school).find((level) => levelSlug(level) === slug) ?? null;
}

/**
 * The section a level belongs to. Only stored for a school that runs more
 * than one, since it carries no information otherwise.
 */
export function sectionForLevel(
  level: string,
  school: SchoolLevels,
): SchoolSection | null {
  const sections = sectionsOf(school);

  if (sections.length < 2) {
    return null;
  }

  return sections.find((section) => SECTION_LEVELS[section].includes(level)) ?? null;
}

/**
 * The classification fields from a form's choices. A TVET school ignores the
 * section boxes; a General Education school must tick at least one, or this
 * returns null.
 */
export function classificationFor(choice: {
  category: SchoolCategory;
  hasNursery: boolean;
  hasPrimary: boolean;
  hasSecondary: boolean;
}): SchoolLevels | null {
  if (choice.category === SchoolCategory.TVET) {
    return { category: SchoolCategory.TVET, type: null, hasNursery: false };
  }

  const type =
    choice.hasPrimary && choice.hasSecondary
      ? SchoolType.PRIMARY_AND_SECONDARY
      : choice.hasPrimary
        ? SchoolType.PRIMARY
        : choice.hasSecondary
          ? SchoolType.SECONDARY
          : null;

  if (!type && !choice.hasNursery) {
    return null;
  }

  return { category: SchoolCategory.GENERAL_EDUCATION, type, hasNursery: choice.hasNursery };
}
