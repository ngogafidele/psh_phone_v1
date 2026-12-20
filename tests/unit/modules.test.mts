import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  MODULE_KINDS,
  classModulesWhere,
  classTeachersWhere,
  moduleFitsClass,
  moduleKindRank,
  modulesTaughtBy,
  moduleWeight,
  readTradeTeachers,
  teacherForTrade,
  teacherLines,
} from "../../lib/modules.ts";

describe("classModulesWhere", () => {
  test("a class with no trade takes only its level's shared subjects", () => {
    assert.deepEqual(classModulesWhere("s1", { level: "Senior 2", tradeId: null }), {
      schoolId: "s1",
      level: "Senior 2",
      AND: [{ tradeId: null }],
    });
  });

  test("a level with a trade takes the shared modules and its trade's", () => {
    assert.deepEqual(classModulesWhere("s1", { level: "Level 4", tradeId: "t1" }), {
      schoolId: "s1",
      level: "Level 4",
      AND: [{ OR: [{ tradeId: null }, { tradeId: "t1" }] }],
    });
  });

  test("leaves OR free for the caller", () => {
    const where = { ...classModulesWhere("s1", { level: "Level 4", tradeId: "t1" }), OR: [{ isActive: true }] };
    assert.equal(where.AND.length, 1);
    assert.deepEqual(where.OR, [{ isActive: true }]);
  });
});

describe("moduleFitsClass", () => {
  const level4Swd = { level: "Level 4", tradeId: "swd" };

  test("a shared module of the level fits", () => {
    assert.equal(moduleFitsClass({ level: "Level 4", tradeId: null }, level4Swd), true);
  });

  test("its own trade's module fits", () => {
    assert.equal(moduleFitsClass({ level: "Level 4", tradeId: "swd" }, level4Swd), true);
  });

  test("another trade's module does not", () => {
    assert.equal(moduleFitsClass({ level: "Level 4", tradeId: "elt" }, level4Swd), false);
  });

  test("another level's module does not", () => {
    assert.equal(moduleFitsClass({ level: "Level 5", tradeId: null }, level4Swd), false);
  });

  test("a level with no trade takes no trade's modules", () => {
    assert.equal(moduleFitsClass({ level: "Level 4", tradeId: "swd" }, { level: "Level 4", tradeId: null }), false);
  });

  test("General Education is unchanged: a subject fits its level", () => {
    assert.equal(moduleFitsClass({ level: "Senior 1", tradeId: null }, { level: "Senior 1", tradeId: null }), true);
  });
});

describe("a shared module's teachers by trade", () => {
  const row = (subjectId: string, tradeId: string | null, staffMemberId: string) => ({ subjectId, tradeId, staffMemberId });
  const english = [row("english", null, "ana"), row("english", "swd", "ben")];

  test("a trade's own teacher takes the module's place there only", () => {
    assert.equal(teacherForTrade(english, "swd")?.staffMemberId, "ben");
    assert.equal(teacherForTrade(english, "elt")?.staffMemberId, "ana");
    assert.equal(teacherForTrade(english, null)?.staffMemberId, "ana");
  });

  test("another trade's teacher never stands in", () => {
    assert.equal(teacherForTrade([row("english", "swd", "ben")], "elt"), null);
    assert.equal(teacherForTrade([row("english", "swd", "ben")], null), null);
    assert.equal(teacherForTrade([], "swd"), null);
  });

  test("the module's teacher has no access where a trade has its own", () => {
    const rows = [...english, row("maths", null, "ana")];
    assert.deepEqual(modulesTaughtBy(rows, "swd", "ana"), ["maths"]);
    assert.deepEqual(modulesTaughtBy(rows, "swd", "ben"), ["english"]);
    assert.deepEqual(modulesTaughtBy(rows, "elt", "ana"), ["english", "maths"]);
    assert.deepEqual(modulesTaughtBy(rows, "elt", "ben"), []);
  });

  test("reads only the class's trade and the rows with none", () => {
    assert.deepEqual(classTeachersWhere({ tradeId: null }), { tradeId: null });
    assert.deepEqual(classTeachersWhere({ tradeId: "swd" }), { OR: [{ tradeId: null }, { tradeId: "swd" }] });
  });

  test("in words", () => {
    const own = [{ trade: { name: "Software" }, teacher: { name: "Ben" } }];
    assert.deepEqual(teacherLines({ teacher: null, tradeTeachers: [] }), []);
    assert.deepEqual(teacherLines({ teacher: { name: "Ana" }, tradeTeachers: [] }), ["Ana"]);
    assert.deepEqual(teacherLines({ teacher: null, tradeTeachers: own }), ["Software: Ben"]);
    assert.deepEqual(teacherLines({ teacher: { name: "Ana" }, tradeTeachers: own }), [
      "Software: Ben",
      "Every other trade: Ana",
    ]);
  });

  test("the form's fields, a blank one taking the teacher off", () => {
    assert.deepEqual(
      readTradeTeachers({ name: "English", teacherId: "ana", "tradeTeacher:swd": " ben ", "tradeTeacher:elt": "", "tradeTeacher:": "x" }),
      [
        { tradeId: "swd", staffMemberId: "ben" },
        { tradeId: "elt", staffMemberId: null },
      ],
    );
  });
});

describe("modules", () => {
  test("weight is credits times 10", () => {
    assert.equal(moduleWeight(10), 100);
    assert.equal(moduleWeight(3), 30);
  });

  test("kinds order complementary, general, specific, then none", () => {
    assert.deepEqual(MODULE_KINDS, ["COMPLEMENTARY", "GENERAL", "SPECIFIC"]);
    assert.ok(moduleKindRank("COMPLEMENTARY") < moduleKindRank("GENERAL"));
    assert.ok(moduleKindRank("GENERAL") < moduleKindRank("SPECIFIC"));
    assert.ok(moduleKindRank("SPECIFIC") < moduleKindRank(null));
  });
});
