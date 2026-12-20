import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  DISCIPLINE_STARTING_POINTS,
  averageOfPoints,
  byPointsAscending,
  pointsFromDeductions,
} from "../../lib/discipline.ts";

describe("pointsFromDeductions", () => {
  test("a clean term keeps every starting point", () => {
    assert.deepEqual(pointsFromDeductions(0), {
      startingPoints: DISCIPLINE_STARTING_POINTS,
      deducted: 0,
      current: 40,
    });
  });

  test("deductions come off the starting points", () => {
    assert.equal(pointsFromDeductions(12).current, 28);
  });

  test("losing exactly the full allowance lands on zero", () => {
    assert.equal(pointsFromDeductions(40).current, 0);
  });

  test("the score is floored at zero, but the deduction is reported in full", () => {
    const points = pointsFromDeductions(55);

    assert.equal(points.current, 0);
    assert.equal(points.deducted, 55);
  });
});

describe("averageOfPoints", () => {
  test("no scores is no average, not zero", () => {
    assert.equal(averageOfPoints([]), null);
  });

  test("rounds to one decimal place", () => {
    assert.equal(averageOfPoints([40, 39, 39]), 39.3);
    assert.equal(averageOfPoints([40, 35]), 37.5);
  });
});

describe("byPointsAscending", () => {
  const student = (name: string, deducted: number) => ({
    name,
    points: pointsFromDeductions(deducted),
  });

  test("lowest points lead, ties fall back to the name (surname first)", () => {
    const sorted = [
      student("Uwase Aline", 0),
      student("Habimana Eric", 10),
      student("Habimana Claude", 10),
      student("Mugisha Jean", 30),
    ].sort(byPointsAscending);

    assert.deepEqual(
      sorted.map((s) => s.name),
      ["Mugisha Jean", "Habimana Claude", "Habimana Eric", "Uwase Aline"],
    );
  });
});
