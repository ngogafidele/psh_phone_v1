import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { SchoolCategory } from "../../lib/generated/prisma/enums.ts";
import { countOf, wordingFor } from "../../lib/wording.ts";

describe("wordingFor", () => {
  test("General Education keeps class, subject and level", () => {
    const w = wordingFor({ category: SchoolCategory.GENERAL_EDUCATION });
    assert.equal(w.isTvet, false);
    assert.equal(`Add ${w.Class}`, "Add Class");
    assert.equal(w.classes, "classes");
    assert.equal(w.ClassTeacher, "Class teacher");
    assert.equal(w.Subjects, "Subjects");
    assert.equal(w.Level, "Level");
    assert.equal(w.aLevel, "a level");
    assert.equal(w.aClass, "a class");
    assert.equal(w.aSubject, "a subject");
  });

  test("TVET calls a class a level, a subject a module, and the grade an RTQF level", () => {
    const w = wordingFor({ category: SchoolCategory.TVET });
    assert.equal(w.isTvet, true);
    assert.equal(`Add ${w.Class}`, "Add Level");
    assert.equal(w.classes, "levels");
    assert.equal(w.ClassTeacher, "Level teacher");
    assert.equal(w.classTeacher, "level teacher");
    assert.equal(w.subject, "module");
    assert.equal(w.Subjects, "Modules");
    assert.equal(w.Level, "RTQF level");
    assert.equal(w.aLevel, "an RTQF level");
    assert.equal(w.aClass, "a level");
    assert.equal(w.aSubject, "a module");
  });
});

describe("countOf", () => {
  test("singular for one, plural otherwise", () => {
    assert.equal(countOf(1, "module", "modules"), "1 module");
    assert.equal(countOf(0, "module", "modules"), "0 modules");
    assert.equal(countOf(3, "level", "levels"), "3 levels");
  });
});
