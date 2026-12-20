import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { classImpactKey, isDeletableYear, type ClassDeleteImpact } from "../../lib/class-delete.ts";
import { deleteClassSchema } from "../../lib/schemas/students.ts";

const impact: ClassDeleteImpact = {
  students: 30,
  pastEnrollments: 2,
  marks: 600,
  reportNotes: 30,
  reassessments: 0,
  assignments: 8,
  lessons: 40,
  classDeductions: 1,
};

describe("classImpactKey", () => {
  it("lists every count in a fixed order", () => {
    assert.equal(classImpactKey(impact), "30,2,600,30,0,8,40,1");
  });

  it("changes when any one count changes", () => {
    for (const field of Object.keys(impact) as (keyof ClassDeleteImpact)[]) {
      assert.notEqual(classImpactKey({ ...impact, [field]: impact[field] + 1 }), classImpactKey(impact), field);
    }
  });
});

describe("isDeletableYear", () => {
  const current = { isCurrent: true, startDate: new Date("2026-09-01") };

  it("allows the current year", () => {
    assert.equal(isDeletableYear(current, current), true);
  });

  it("allows a later year", () => {
    assert.equal(isDeletableYear({ isCurrent: false, startDate: new Date("2027-09-01") }, current), true);
  });

  it("refuses a finished year", () => {
    assert.equal(isDeletableYear({ isCurrent: false, startDate: new Date("2025-09-01") }, current), false);
  });

  it("allows any year when none is current", () => {
    assert.equal(isDeletableYear({ isCurrent: false, startDate: new Date("2025-09-01") }, null), true);
  });
});

describe("deleteClassSchema", () => {
  it("takes a class alone on the first call", () => {
    assert.deepEqual(deleteClassSchema.parse({ classId: " c1 " }), { classId: "c1" });
  });

  it("refuses no class", () => {
    assert.equal(deleteClassSchema.safeParse({ classId: "" }).success, false);
  });
});
