import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { addMonitorSchema } from "../../lib/schemas/school.ts";

describe("addMonitorSchema", () => {
  test("lower-cases and trims the email", () => {
    const parsed = addMonitorSchema.parse({ email: "  Aime@Example.RW ", name: "Ndayisenga Aime" });
    assert.equal(parsed.email, "aime@example.rw");
  });

  test("the name is optional, for promoting an existing account", () => {
    assert.equal(addMonitorSchema.parse({ email: "a@b.rw" }).name, undefined);
    assert.equal(addMonitorSchema.parse({ email: "a@b.rw", name: "  " }).name, undefined);
  });

  test("a given name has its spaces collapsed", () => {
    assert.equal(addMonitorSchema.parse({ email: "a@b.rw", name: " Uwase   Aline " }).name, "Uwase Aline");
  });

  test("refuses a missing or malformed email", () => {
    assert.equal(addMonitorSchema.safeParse({ email: "" }).success, false);
    assert.equal(addMonitorSchema.safeParse({ email: "not-an-email" }).success, false);
  });
});
