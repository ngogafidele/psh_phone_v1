import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { confirmsName, deletesAnything, impactKey } from "../../lib/reclassify.ts";

const impact = (
  classes: number,
  enrollments: number,
  assignments: number,
  subjects: number,
  marks = 0,
  trades = 0,
) => ({ classes, enrollments, assignments, subjects, marks, trades });

describe("impactKey", () => {
  test("names every count, in a fixed order", () => {
    assert.equal(impactKey(impact(2, 40, 3, 12, 300, 4)), "2,40,3,12,300,4");
  });

  test("differs when any count differs", () => {
    assert.notEqual(impactKey(impact(2, 40, 3, 12)), impactKey(impact(2, 41, 3, 12)));
    assert.notEqual(impactKey(impact(2, 40, 3, 12, 0)), impactKey(impact(2, 40, 3, 12, 1)));
    assert.notEqual(impactKey(impact(2, 40, 3, 12, 0, 0)), impactKey(impact(2, 40, 3, 12, 0, 1)));
  });
});

describe("deletesAnything", () => {
  test("nothing to delete needs no confirmation", () => {
    assert.equal(deletesAnything(impact(0, 0, 0, 0, 0)), false);
  });

  test("any one count is enough", () => {
    assert.equal(deletesAnything(impact(0, 0, 0, 1)), true);
    assert.equal(deletesAnything(impact(1, 0, 0, 0)), true);
    assert.equal(deletesAnything(impact(0, 0, 0, 0, 1)), true);
    assert.equal(deletesAnything(impact(0, 0, 0, 0, 0, 1)), true);
  });
});

describe("confirmsName", () => {
  test("the school's name, ignoring case and outer spaces", () => {
    assert.equal(confirmsName("  kigali heights academy ", "Kigali Heights Academy"), true);
  });

  test("anything else, or nothing, does not confirm", () => {
    assert.equal(confirmsName("Kigali Heights", "Kigali Heights Academy"), false);
    assert.equal(confirmsName("", "Kigali Heights Academy"), false);
    assert.equal(confirmsName(undefined, "Kigali Heights Academy"), false);
  });
});
