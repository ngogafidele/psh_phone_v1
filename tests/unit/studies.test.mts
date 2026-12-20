import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { SchoolCategory, SchoolType } from "../../lib/generated/prisma/enums.ts";
import {
  subjectSchema,
  toggleSubjectSchema,
  updateSubjectSchema,
} from "../../lib/schemas/studies.ts";
import { levelOrder, summariseLevels } from "../../lib/studies.ts";

/** A General Education school of the given type, without nursery. */
const general = (type: SchoolType) => ({
  category: SchoolCategory.GENERAL_EDUCATION,
  type,
  hasNursery: false,
});
const tvet = { category: SchoolCategory.TVET, type: null, hasNursery: false };

describe("subjectSchema", () => {
  // What the dialog posts at the least: a name and the maximum, as text.
  const form = { name: "Mathematics", maxMarks: "100" };
  const maxErrors = (maxMarks: unknown) => {
    const result = subjectSchema.safeParse({ ...form, maxMarks });
    return result.success ? [] : (result.error.flatten().fieldErrors.maxMarks ?? []);
  };

  test("trims the name and upper-cases the code", () => {
    const result = subjectSchema.safeParse({ ...form, name: "  Mathematics ", code: "math" });
    assert.ok(result.success);
    assert.deepEqual(result.data, { name: "Mathematics", code: "MATH", maxMarks: 100, periodsPerWeek: null });
  });

  test("periods a week is optional, a whole number from 1 to 40", () => {
    assert.equal(subjectSchema.parse(form).periodsPerWeek, null);
    assert.equal(subjectSchema.parse({ ...form, periodsPerWeek: " " }).periodsPerWeek, null);
    assert.equal(subjectSchema.parse({ ...form, periodsPerWeek: "6" }).periodsPerWeek, 6);
    assert.equal(subjectSchema.parse({ ...form, periodsPerWeek: "40" }).periodsPerWeek, 40);
    assert.ok(!subjectSchema.safeParse({ ...form, periodsPerWeek: "0" }).success);
    assert.ok(!subjectSchema.safeParse({ ...form, periodsPerWeek: "41" }).success);
    assert.ok(!subjectSchema.safeParse({ ...form, periodsPerWeek: "5.5" }).success);
  });

  test("a blank or missing code is no code", () => {
    assert.equal(subjectSchema.parse({ ...form, code: "  " }).code, undefined);
    assert.equal(subjectSchema.parse(form).code, undefined);
  });

  test("a code is letters and digits only, at most 10", () => {
    assert.ok(!subjectSchema.safeParse({ ...form, code: "MA-TH" }).success);
    assert.ok(!subjectSchema.safeParse({ ...form, code: "ABCDEFGHIJK" }).success);
    assert.ok(subjectSchema.safeParse({ ...form, code: "ABCDEFGHIJ" }).success);
  });

  test("a name needs two characters and at most 80", () => {
    assert.ok(!subjectSchema.safeParse({ ...form, name: " M " }).success);
    assert.ok(!subjectSchema.safeParse({ ...form, name: "M".repeat(81) }).success);
  });

  test("the maximum marks are required, and read as a number", () => {
    assert.equal(subjectSchema.parse({ ...form, maxMarks: " 40 " }).maxMarks, 40);
    assert.deepEqual(maxErrors(""), ["Enter the subject's maximum marks."]);
    assert.deepEqual(maxErrors(undefined), ["Enter the subject's maximum marks."]);
  });

  test("the maximum is a whole number from 1 to 1000", () => {
    assert.deepEqual(maxErrors("12.5"), ["Use a whole number, e.g. 100."]);
    assert.deepEqual(maxErrors("-5"), ["Use a whole number, e.g. 100."]);
    assert.deepEqual(maxErrors("ten"), ["Use a whole number, e.g. 100."]);
    assert.deepEqual(maxErrors("0"), ["The maximum must be at least 1."]);
    assert.deepEqual(maxErrors("1001"), ["Keep the maximum to 1000 or less."]);
    assert.deepEqual(maxErrors("1"), []);
    assert.deepEqual(maxErrors("1000"), []);
  });

  // The level is the page's, checked by the action against the school; a form
  // that sends one cannot move a subject, because the schema drops it.
  test("a level sent with the form is not read", () => {
    const result = subjectSchema.parse({ ...form, level: "Senior 6" });
    assert.equal("level" in result, false);
    assert.equal("level" in updateSubjectSchema.parse({ ...form, subjectId: "s", level: "Senior 6" }), false);
  });

  test("a blank or missing teacher is no teacher", () => {
    assert.equal(subjectSchema.parse({ ...form, teacherId: "  " }).teacherId, undefined);
    assert.equal(subjectSchema.parse(form).teacherId, undefined);
    assert.equal(subjectSchema.parse({ ...form, teacherId: " t1 " }).teacherId, "t1");
  });

  test("an edit names the subject", () => {
    assert.ok(!updateSubjectSchema.safeParse(form).success);
  });
});

describe("toggleSubjectSchema", () => {
  test("carries the state wanted, not a flip", () => {
    assert.equal(toggleSubjectSchema.parse({ subjectId: "s", active: "false" }).active, false);
    assert.equal(toggleSubjectSchema.parse({ subjectId: "s", active: "true" }).active, true);
    assert.ok(!toggleSubjectSchema.safeParse({ subjectId: "s" }).success);
  });
});

describe("levelOrder", () => {
  test("sorts by the school's level order, not alphabetically", () => {
    const sorted = ["Senior 2", "Primary 6", "Senior 10", "Primary 1"].sort(
      levelOrder(general(SchoolType.PRIMARY_AND_SECONDARY)),
    );
    assert.deepEqual(sorted, ["Primary 1", "Primary 6", "Senior 2", "Senior 10"]);
  });
});

describe("summariseLevels", () => {
  test("lists every offered level, with 0 where there are no subjects", () => {
    const summary = summariseLevels(
      [
        { level: "Senior 1", subjects: 7 },
        { level: "Senior 4", subjects: 3 },
      ],
      general(SchoolType.SECONDARY),
    );
    assert.equal(summary.length, 6);
    assert.deepEqual(summary[0], { level: "Senior 1", subjects: 7 });
    assert.deepEqual(summary[1], { level: "Senior 2", subjects: 0 });
    assert.deepEqual(summary[3], { level: "Senior 4", subjects: 3 });
  });

  test("a TVET school lists Levels 3-5", () => {
    assert.deepEqual(
      summariseLevels([], tvet).map((entry) => entry.level),
      ["Level 3", "Level 4", "Level 5"],
    );
  });

  test("a count at a level the school does not offer is left out", () => {
    const summary = summariseLevels([{ level: "Primary 1", subjects: 5 }], general(SchoolType.SECONDARY));
    assert.equal(summary.some((entry) => entry.level === "Primary 1"), false);
  });
});
