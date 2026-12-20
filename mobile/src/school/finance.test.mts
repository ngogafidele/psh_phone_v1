import assert from "node:assert/strict";
import { test } from "node:test";

import { currentPeriodSlug, periodSlug } from "./finance.ts";

test("budget periods are named as the website names them", () => {
  assert.equal(periodSlug(2026, 1), "sep-dec-2026");
  assert.equal(periodSlug(2026, 2), "jan-apr-2027");
  assert.equal(periodSlug(2026, 3), "may-aug-2027");
});

test("today's period follows Kigali's calendar", () => {
  assert.equal(currentPeriodSlug(new Date("2026-12-20T10:00:00Z")), "sep-dec-2026");
  assert.equal(currentPeriodSlug(new Date("2027-02-01T10:00:00Z")), "jan-apr-2027");
  assert.equal(currentPeriodSlug(new Date("2027-06-15T10:00:00Z")), "may-aug-2027");
  // 23:00 UTC on 31 August is already 1 September in Kigali.
  assert.equal(currentPeriodSlug(new Date("2027-08-31T23:00:00Z")), "sep-dec-2027");
});
