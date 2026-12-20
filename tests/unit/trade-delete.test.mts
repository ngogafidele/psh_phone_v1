import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { deleteTradeSchema } from "../../lib/schemas/studies.ts";
import { tradeImpactKey, type TradeDeleteImpact } from "../../lib/trade-delete.ts";

const impact = (levels = 0, modules = 0, assignments = 0, lessons = 0, marks = 0, reassessments = 0): TradeDeleteImpact => ({
  levels,
  modules,
  assignments,
  lessons,
  marks,
  reassessments,
});

describe("tradeImpactKey", () => {
  it("lists every count in a fixed order", () => {
    assert.equal(tradeImpactKey(impact(1, 4, 2, 6, 120, 3)), "1,4,2,6,120,3");
  });

  it("changes when any one count changes", () => {
    const base = impact(1, 4, 2, 6, 120, 3);
    for (const field of Object.keys(base) as (keyof TradeDeleteImpact)[]) {
      assert.notEqual(tradeImpactKey({ ...base, [field]: base[field] + 1 }), tradeImpactKey(base), field);
    }
  });
});

describe("deleteTradeSchema", () => {
  it("takes a trade alone on the first call", () => {
    assert.deepEqual(deleteTradeSchema.parse({ tradeId: " t1 " }), { tradeId: "t1" });
  });

  it("carries the confirmation on the second", () => {
    const parsed = deleteTradeSchema.parse({ tradeId: "t1", confirmName: "Masonry", confirmedImpact: "0,0,0,0,0,0" });
    assert.equal(parsed.confirmName, "Masonry");
    assert.equal(parsed.confirmedImpact, "0,0,0,0,0,0");
  });

  it("refuses no trade", () => {
    assert.equal(deleteTradeSchema.safeParse({ tradeId: "  " }).success, false);
  });
});
