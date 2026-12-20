import assert from "node:assert/strict";
import { test } from "node:test";

import { formatKigali, parseKigaliDateTime, toKigaliDate, toKigaliDateTime, tomorrowAt } from "./time.ts";

test("a moment is written as Kigali wall-clock time", () => {
  assert.equal(toKigaliDateTime(new Date("2026-12-20T12:05:00Z")), "2026-12-20T14:05");
  // 23:30 UTC is already the next day in Kigali.
  assert.equal(toKigaliDate(new Date("2026-12-20T23:30:00Z")), "2026-12-21");
});

test("typed times are read as Kigali time and impossible ones refused", () => {
  assert.equal(parseKigaliDateTime("2026-12-20 14:05")?.toISOString(), "2026-12-20T12:05:00.000Z");
  assert.equal(parseKigaliDateTime("2026-12-20T08:00")?.toISOString(), "2026-12-20T06:00:00.000Z");
  assert.equal(parseKigaliDateTime("2026-02-30 10:00"), null);
  assert.equal(parseKigaliDateTime("2026-12-20 25:00"), null);
  assert.equal(parseKigaliDateTime("tomorrow"), null);
});

test("times are shown relative to today in Kigali", () => {
  const now = new Date("2026-12-20T10:00:00Z");

  assert.equal(formatKigali("2026-12-20T12:05:00Z", now), "14:05");
  assert.equal(formatKigali("2026-12-19T12:05:00Z", now), "Yesterday 14:05");
  assert.equal(formatKigali("2026-12-21T06:00:00Z", now), "Tomorrow 08:00");
  assert.equal(formatKigali("2026-12-03T06:00:00Z", now), "3 Dec 08:00");
});

test("tomorrow at 8 is 06:00 UTC the next Kigali day", () => {
  assert.equal(tomorrowAt(8, new Date("2026-12-20T23:30:00Z")).toISOString(), "2026-12-22T06:00:00.000Z");
  assert.equal(tomorrowAt(8, new Date("2026-12-20T10:00:00Z")).toISOString(), "2026-12-21T06:00:00.000Z");
});
