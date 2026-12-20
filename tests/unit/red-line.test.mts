import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  RED_LINE_MAX,
  RED_LINE_MIN,
  isBelowRedLine,
  pointsFromDeductions,
} from "../../lib/discipline.ts";
import { redLineSchema } from "../../lib/schemas/discipline.ts";

describe("isBelowRedLine", () => {
  test("no red line means nobody is below it", () => {
    assert.equal(isBelowRedLine(0, null), false);
  });

  test("under the line is below", () => {
    assert.equal(isBelowRedLine(19, 20), true);
  });

  test("on the line is not below", () => {
    assert.equal(isBelowRedLine(20, 20), false);
  });

  test("a score floored at zero is below any line", () => {
    assert.equal(isBelowRedLine(pointsFromDeductions(55).current, RED_LINE_MIN), true);
  });

  test("the range runs from 1 to one under the starting points", () => {
    assert.equal(RED_LINE_MIN, 1);
    assert.equal(RED_LINE_MAX, 39);
  });
});

describe("redLineSchema", () => {
  test("ticked with a number sets the line", () => {
    assert.deepEqual(redLineSchema.parse({ enabled: "on", redLine: "20" }), { redLine: 20 });
  });

  test("unticked clears the line, whatever the box holds", () => {
    assert.deepEqual(redLineSchema.parse({ redLine: "abc" }), { redLine: null });
    assert.deepEqual(redLineSchema.parse({}), { redLine: null });
  });

  test("the ends of the range are accepted", () => {
    assert.deepEqual(redLineSchema.parse({ enabled: "on", redLine: "1" }), { redLine: 1 });
    assert.deepEqual(redLineSchema.parse({ enabled: "on", redLine: "39" }), { redLine: 39 });
  });

  for (const value of ["", "0", "40", "-3", "12.5", "twenty"]) {
    test(`ticked with "${value}" is refused on the red line field`, () => {
      const result = redLineSchema.safeParse({ enabled: "on", redLine: value });

      assert.equal(result.success, false);
      assert.deepEqual(result.error?.issues.map((issue) => issue.path), [["redLine"]]);
    });
  }
});
