import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { featureChanges } from "../../lib/school-features.ts";
import { schoolFeaturesSchema } from "../../lib/schemas/school.ts";

const SWITCHABLE = ["staff", "discipline", "messaging", "studies"];

describe("featureChanges", () => {
  test("with nothing stored and nothing off, nothing is written", () => {
    assert.deepEqual(featureChanges(SWITCHABLE, new Map(), []), []);
  });

  test("no row means on, so switching off writes one row", () => {
    assert.deepEqual(featureChanges(SWITCHABLE, new Map(), ["messaging"]), [
      { feature: "messaging", enabled: false },
    ]);
  });

  test("a feature already off and still wanted off is not rewritten", () => {
    const stored = new Map([["messaging", false]]);

    assert.deepEqual(featureChanges(SWITCHABLE, stored, ["messaging"]), []);
  });

  test("switching back on writes enabled: true rather than deleting", () => {
    const stored = new Map([["messaging", false]]);

    assert.deepEqual(featureChanges(SWITCHABLE, stored, []), [
      { feature: "messaging", enabled: true },
    ]);
  });

  test("a row stored as on behaves like no row", () => {
    const stored = new Map([["studies", true]]);

    assert.deepEqual(featureChanges(SWITCHABLE, stored, []), []);
    assert.deepEqual(featureChanges(SWITCHABLE, stored, ["studies"]), [
      { feature: "studies", enabled: false },
    ]);
  });

  test("only changed features are written, in the given order", () => {
    const stored = new Map([
      ["staff", false],
      ["discipline", false],
    ]);

    assert.deepEqual(featureChanges(SWITCHABLE, stored, ["discipline", "studies"]), [
      { feature: "staff", enabled: true },
      { feature: "studies", enabled: false },
    ]);
  });

  test("keys outside the switchable list are ignored", () => {
    assert.deepEqual(featureChanges(SWITCHABLE, new Map(), ["students", "nope"]), []);
  });
});

describe("schoolFeaturesSchema", () => {
  test("accepts a school and an empty list", () => {
    assert.equal(schoolFeaturesSchema.safeParse({ schoolId: "s1", off: [] }).success, true);
  });

  test("requires a school", () => {
    assert.equal(schoolFeaturesSchema.safeParse({ schoolId: " ", off: [] }).success, false);
  });

  test("refuses blank keys", () => {
    assert.equal(
      schoolFeaturesSchema.safeParse({ schoolId: "s1", off: ["messaging", ""] }).success,
      false,
    );
  });
});
