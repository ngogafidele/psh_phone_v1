import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { RTB_COMPLEMENTARY, RTB_TRADES, type RtbModule } from "../../lib/curriculum/rtb.ts";
import {
  alreadyAdded,
  choiceKey,
  findRtbTrade,
  matchSchoolTrade,
  parseRtbLevel,
  rtbChoices,
  rtbTradeIndex,
  RTB_LEVELS,
} from "../../lib/rtb-list.ts";

const everyLevel = () =>
  RTB_TRADES.flatMap((trade) =>
    RTB_LEVELS.filter((level) => trade.levels[level]).map((level) => ({ trade, level, modules: trade.levels[level]! })),
  );

describe("the RTB list fits what a school's modules may hold", () => {
  const all: RtbModule[] = [
    ...RTB_LEVELS.flatMap((level) => RTB_COMPLEMENTARY[level]),
    ...everyLevel().flatMap(({ modules }) => modules),
  ];

  test("codes: letters and digits, at most 10, or none", () => {
    for (const entry of all) {
      assert.ok(entry.code === null || /^[A-Z0-9]{1,10}$/.test(entry.code), `${entry.code} ${entry.name}`);
    }
  });

  test("titles: tidy and at most 80 characters", () => {
    for (const entry of all) {
      assert.ok(entry.name.length > 0 && entry.name.length <= 80, entry.name);
      assert.equal(entry.name, entry.name.replace(/\s+/g, " ").trim(), entry.name);
      assert.doesNotMatch(entry.name, /20\d\d\s*-\s*20\d\d/, entry.name);
    }
  });

  test("credits: whole, 1-40, so the weight (credits x 10) is within a module's 1-1000", () => {
    for (const entry of all) {
      assert.ok(Number.isInteger(entry.credits) && entry.credits >= 1 && entry.credits <= 40, `${entry.code} ${entry.credits}`);
    }
  });

  test("within a level and trade, no code or title twice (the database's unique indexes)", () => {
    const lists = [
      ...RTB_LEVELS.map((level) => RTB_COMPLEMENTARY[level]),
      ...everyLevel().map(({ modules }) => modules),
    ];
    for (const list of lists) {
      const codes = list.map((entry) => entry.code).filter((code) => code !== null);
      assert.equal(new Set(codes).size, codes.length, codes.join(","));
      const names = list.map((entry) => entry.name.toLowerCase());
      assert.equal(new Set(names).size, names.length, names.join(","));
    }
  });

  test("trades: unique names, codes a school's trade may hold, RTQF levels 3-5 only", () => {
    const names = RTB_TRADES.map((trade) => trade.name);
    assert.equal(new Set(names).size, names.length);
    for (const trade of RTB_TRADES) {
      assert.ok(trade.name.length <= 80 && trade.sector.length <= 80, trade.name);
      assert.ok(trade.code === null || /^[A-Z0-9]{1,12}$/.test(trade.code), `${trade.name} ${trade.code}`);
      assert.ok(Object.keys(trade.levels).every((level) => ["3", "4", "5"].includes(level)), trade.name);
      assert.ok(Object.keys(trade.levels).length > 0, trade.name);
    }
  });

  test("complementary modules are only in the complementary lists", () => {
    for (const { modules } of everyLevel()) {
      for (const entry of modules) assert.ok(!entry.code?.startsWith("CCM"), `${entry.code}`);
    }
  });
});

describe("choosing from the RTB list", () => {
  const trade = RTB_TRADES.find((entry) => entry.levels[4])!;

  test("the index lists each trade's levels, without modules", () => {
    const index = rtbTradeIndex();
    assert.equal(index.length, RTB_TRADES.length);
    const entry = index.find((item) => item.name === trade.name)!;
    assert.ok(entry.levels.includes(4));
    assert.equal("modules" in entry, false);
  });

  test("a level offers its complementary modules, then the trade's own", () => {
    const choices = rtbChoices(trade, 4);
    assert.equal(choices.length, RTB_COMPLEMENTARY[4].length + trade.levels[4]!.length);
    assert.equal(choices[0].kind, "COMPLEMENTARY");
    assert.ok(choices.every((choice) => choice.key === choiceKey(choice.kind, choice)));
    assert.equal(new Set(choices.map((choice) => choice.key)).size, choices.length);
  });

  test("keys say whether a module is shared, and fall back to the title", () => {
    assert.equal(choiceKey("COMPLEMENTARY", { code: "CCMEN402", name: "English", credits: 3 }), "C:CCMEN402");
    assert.equal(choiceKey("SPECIFIC", { code: null, name: "Bed Making", credits: 5 }), "T:name:Bed Making");
  });

  test("a module the school has, by code or title in any case, is already added", () => {
    const entry = { code: "SWDPR401", name: "Program in Python", credits: 10 };
    assert.equal(alreadyAdded(entry, [{ code: "swdpr401", name: "Anything" }]), true);
    assert.equal(alreadyAdded(entry, [{ code: null, name: " program in python " }]), true);
    assert.equal(alreadyAdded(entry, [{ code: "SWDPR402", name: "Program in Java" }]), false);
    assert.equal(alreadyAdded({ ...entry, code: null }, [{ code: null, name: "Other" }]), false);
  });

  test("the school's trade is the one of the same name", () => {
    const trades = [{ id: "1", name: "software development" }, { id: "2", name: "Tourism" }];
    assert.equal(matchSchoolTrade("Software development", trades)?.id, "1");
    assert.equal(matchSchoolTrade("Networking", trades), null);
  });

  test("only RTQF levels 3-5 and RTB's trade names are read", () => {
    assert.equal(parseRtbLevel("4"), 4);
    assert.equal(parseRtbLevel("2"), null);
    assert.equal(parseRtbLevel("x"), null);
    assert.equal(findRtbTrade(trade.name), trade);
    assert.equal(findRtbTrade("Not a trade"), null);
  });
});
