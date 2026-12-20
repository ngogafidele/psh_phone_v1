import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  classificationFor,
  isLevelOffered,
  levelFromSlug,
  levelSlug,
  levelsForSchool,
  sectionForLevel,
  sectionsOf,
  type SchoolLevels,
} from "../../lib/academic-levels.ts";
import {
  SchoolCategory,
  SchoolSection,
  SchoolType,
} from "../../lib/generated/prisma/enums.ts";

const general = (type: SchoolType | null, hasNursery = false): SchoolLevels => ({
  category: SchoolCategory.GENERAL_EDUCATION,
  type,
  hasNursery,
});
const tvet: SchoolLevels = { category: SchoolCategory.TVET, type: null, hasNursery: false };

describe("levelsForSchool", () => {
  test("a primary school offers Primary 1 to 6", () => {
    assert.deepEqual(levelsForSchool(general(SchoolType.PRIMARY)), [
      "Primary 1",
      "Primary 2",
      "Primary 3",
      "Primary 4",
      "Primary 5",
      "Primary 6",
    ]);
  });

  test("a secondary school offers Senior 1 to 6", () => {
    const levels = levelsForSchool(general(SchoolType.SECONDARY));

    assert.equal(levels.length, 6);
    assert.ok(levels.every((level) => level.startsWith("Senior ")));
  });

  test("a combined school offers both, primary first", () => {
    const levels = levelsForSchool(general(SchoolType.PRIMARY_AND_SECONDARY));

    assert.equal(levels.length, 12);
    assert.equal(levels[0], "Primary 1");
    assert.equal(levels.at(-1), "Senior 6");
  });

  test("nursery comes first, before primary", () => {
    const levels = levelsForSchool(general(SchoolType.PRIMARY, true));

    assert.deepEqual(levels.slice(0, 4), ["Nursery 1", "Nursery 2", "Nursery 3", "Primary 1"]);
    assert.equal(levels.length, 9);
  });

  test("a nursery-only school offers Nursery 1 to 3", () => {
    assert.deepEqual(levelsForSchool(general(null, true)), ["Nursery 1", "Nursery 2", "Nursery 3"]);
  });

  test("a TVET school offers Level 3 to 5", () => {
    assert.deepEqual(levelsForSchool(tvet), ["Level 3", "Level 4", "Level 5"]);
  });
});

describe("isLevelOffered", () => {
  test("rejects a level the school does not run", () => {
    assert.equal(isLevelOffered("Senior 4", general(SchoolType.PRIMARY)), false);
    assert.equal(isLevelOffered("Primary 3", general(SchoolType.SECONDARY)), false);
    assert.equal(isLevelOffered("Nursery 1", general(SchoolType.PRIMARY)), false);
    assert.equal(isLevelOffered("Senior 4", tvet), false);
    assert.equal(isLevelOffered("Level 4", general(SchoolType.SECONDARY)), false);
  });

  test("accepts a level the school runs", () => {
    assert.equal(isLevelOffered("Senior 4", general(SchoolType.PRIMARY_AND_SECONDARY)), true);
    assert.equal(isLevelOffered("Nursery 3", general(SchoolType.PRIMARY, true)), true);
    assert.equal(isLevelOffered("Level 5", tvet), true);
  });

  test("is exact, not a prefix match", () => {
    assert.equal(isLevelOffered("Primary 7", general(SchoolType.PRIMARY)), false);
    assert.equal(isLevelOffered("primary 1", general(SchoolType.PRIMARY)), false);
    assert.equal(isLevelOffered("Level 2", tvet), false);
  });
});

describe("level slugs", () => {
  test("a level's URL segment is lower case with a hyphen", () => {
    assert.equal(levelSlug("Primary 1"), "primary-1");
    assert.equal(levelSlug("Nursery 3"), "nursery-3");
    assert.equal(levelSlug("Level 4"), "level-4");
  });

  test("every level the school offers comes back from its slug", () => {
    for (const school of [general(SchoolType.PRIMARY_AND_SECONDARY, true), tvet]) {
      for (const level of levelsForSchool(school)) {
        assert.equal(levelFromSlug(levelSlug(level), school), level);
      }
    }
  });

  test("a level the school does not offer, or no level, is null", () => {
    assert.equal(levelFromSlug("senior-1", general(SchoolType.PRIMARY)), null);
    assert.equal(levelFromSlug("primary-7", general(SchoolType.PRIMARY)), null);
    assert.equal(levelFromSlug("Primary-1", general(SchoolType.PRIMARY)), null);
    assert.equal(levelFromSlug("primary 1", general(SchoolType.PRIMARY)), null);
    assert.equal(levelFromSlug("", tvet), null);
  });
});

describe("sectionsOf", () => {
  test("lists a General Education school's sections, youngest first", () => {
    assert.deepEqual(sectionsOf(general(SchoolType.PRIMARY_AND_SECONDARY, true)), [
      SchoolSection.NURSERY,
      SchoolSection.PRIMARY,
      SchoolSection.SECONDARY,
    ]);
  });

  test("a TVET school has none", () => {
    assert.deepEqual(sectionsOf(tvet), []);
  });
});

describe("sectionForLevel", () => {
  test("is only recorded for schools that run more than one section", () => {
    assert.equal(sectionForLevel("Primary 3", general(SchoolType.PRIMARY)), null);
    assert.equal(sectionForLevel("Senior 3", general(SchoolType.SECONDARY)), null);
    assert.equal(sectionForLevel("Level 4", tvet), null);
  });

  test("follows the level in a combined school", () => {
    const school = general(SchoolType.PRIMARY_AND_SECONDARY);

    assert.equal(sectionForLevel("Primary 3", school), SchoolSection.PRIMARY);
    assert.equal(sectionForLevel("Senior 1", school), SchoolSection.SECONDARY);
    assert.equal(sectionForLevel("Nursery 1", school), null);
  });

  test("nursery and primary together are two sections", () => {
    const school = general(SchoolType.PRIMARY, true);

    assert.equal(sectionForLevel("Nursery 2", school), SchoolSection.NURSERY);
    assert.equal(sectionForLevel("Primary 2", school), SchoolSection.PRIMARY);
  });
});

describe("classificationFor", () => {
  const choice = (category: SchoolCategory, nursery: boolean, primary: boolean, secondary: boolean) =>
    classificationFor({ category, hasNursery: nursery, hasPrimary: primary, hasSecondary: secondary });
  const GE = SchoolCategory.GENERAL_EDUCATION;

  test("the section boxes collapse into type and nursery", () => {
    assert.deepEqual(choice(GE, false, true, true), general(SchoolType.PRIMARY_AND_SECONDARY));
    assert.deepEqual(choice(GE, false, true, false), general(SchoolType.PRIMARY));
    assert.deepEqual(choice(GE, true, false, true), general(SchoolType.SECONDARY, true));
    assert.deepEqual(choice(GE, true, false, false), general(null, true));
  });

  test("General Education with no section is refused", () => {
    assert.equal(choice(GE, false, false, false), null);
  });

  test("TVET ignores the section boxes", () => {
    assert.deepEqual(choice(SchoolCategory.TVET, true, true, true), tvet);
    assert.deepEqual(choice(SchoolCategory.TVET, false, false, false), tvet);
  });
});
