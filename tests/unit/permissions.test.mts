import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  backBySuggestions,
  canTextParentLater,
  fromKigaliDateTime,
  permissionStatus,
  permissionStatusWhere,
  returnedLate,
  startOfKigaliDay,
  toKigaliDateTimeInput,
  type PermissionTimes,
} from "../../lib/permissions.ts";
import { grantPermissionSchema } from "../../lib/schemas/permissions.ts";

const at = (iso: string) => new Date(iso);

// Leaves 14:00, due back 18:00 Kigali (12:00 and 16:00 UTC).
const outing: PermissionTimes = {
  departsAt: at("2026-10-02T12:00:00Z"),
  returnsBy: at("2026-10-02T16:00:00Z"),
  returnedAt: null,
};

describe("permissionStatus", () => {
  test("before departure the student has not left", () => {
    assert.equal(permissionStatus(outing, at("2026-10-02T11:59:00Z")), "upcoming");
  });

  test("from departure until the due time they are out", () => {
    assert.equal(permissionStatus(outing, outing.departsAt), "out");
    assert.equal(permissionStatus(outing, at("2026-10-02T14:00:00Z")), "out");
    assert.equal(permissionStatus(outing, outing.returnsBy), "out");
  });

  test("after the due time with no return they are overdue", () => {
    assert.equal(permissionStatus(outing, at("2026-10-02T16:00:01Z")), "overdue");
  });

  test("a confirmed return wins, whatever the clock says", () => {
    const back = { ...outing, returnedAt: at("2026-10-02T15:00:00Z") };

    assert.equal(permissionStatus(back, at("2026-10-05T00:00:00Z")), "returned");
  });
});

describe("returnedLate", () => {
  test("not late while still out", () => {
    assert.equal(returnedLate(outing), false);
  });

  test("on time up to and including the due moment", () => {
    assert.equal(returnedLate({ ...outing, returnedAt: outing.returnsBy }), false);
  });

  test("late after it", () => {
    assert.equal(
      returnedLate({ ...outing, returnedAt: at("2026-10-02T16:30:00Z") }),
      true,
    );
  });
});

describe("permissionStatusWhere", () => {
  const now = at("2026-10-02T14:00:00Z");

  // An in-memory evaluation of exactly the filters handed to Prisma, so the
  // filter and the badge are proven to share their boundaries.
  type Range = { gt?: Date; gte?: Date; lt?: Date; lte?: Date };
  function matches(where: Record<string, unknown>, row: PermissionTimes) {
    return Object.entries(where).every(([field, condition]) => {
      const value = row[field as keyof PermissionTimes];

      if (condition === null) return value === null;
      const c = condition as Range & { not?: null };
      if ("not" in c) return value !== null;
      if (!(value instanceof Date)) return false;
      if (c.gt && !(value > c.gt)) return false;
      if (c.gte && !(value >= c.gte)) return false;
      if (c.lt && !(value < c.lt)) return false;
      if (c.lte && !(value <= c.lte)) return false;
      return true;
    });
  }

  const moments = [
    "2026-10-02T11:00:00Z",
    "2026-10-02T12:00:00Z",
    "2026-10-02T14:00:00Z",
    "2026-10-02T16:00:00Z",
    "2026-10-02T17:00:00Z",
  ];

  test("each row matches exactly the filter its badge names", () => {
    const rows: PermissionTimes[] = [
      outing,
      { ...outing, returnedAt: at("2026-10-02T13:00:00Z") },
    ];

    for (const iso of moments) {
      const clock = at(iso);

      for (const row of rows) {
        const status = permissionStatus(row, clock);

        for (const candidate of ["upcoming", "out", "overdue", "returned"] as const) {
          assert.equal(
            matches(permissionStatusWhere(candidate, clock) as Record<string, unknown>, row),
            candidate === status,
            `${candidate} at ${iso} for a row that is ${status}`,
          );
        }
      }
    }
  });

  test("uses the clock it is given", () => {
    assert.deepEqual(permissionStatusWhere("overdue", now), {
      returnedAt: null,
      returnsBy: { lt: now },
    });
  });
});

describe("Kigali wall-clock time", () => {
  test("a form value is read as Kigali time, two hours ahead of UTC", () => {
    assert.equal(
      fromKigaliDateTime("2026-10-02T14:00")?.toISOString(),
      "2026-10-02T12:00:00.000Z",
    );
  });

  test("seconds, if a browser sends them, are accepted", () => {
    assert.equal(
      fromKigaliDateTime("2026-10-02T14:00:30")?.toISOString(),
      "2026-10-02T12:00:00.000Z",
    );
  });

  test("anything else is refused", () => {
    assert.equal(fromKigaliDateTime(""), null);
    assert.equal(fromKigaliDateTime("2026-10-02"), null);
    assert.equal(fromKigaliDateTime("2026-02-30T10:00"), null);
    assert.equal(fromKigaliDateTime("2026-10-02T25:00"), null);
  });

  test("round-trips back to the form value", () => {
    assert.equal(toKigaliDateTimeInput(at("2026-10-02T12:00:00Z")), "2026-10-02T14:00");
    // 23:30 UTC is already the next morning in Kigali.
    assert.equal(toKigaliDateTimeInput(at("2026-10-02T23:30:00Z")), "2026-10-03T01:30");
  });

  test("the Kigali day starts at 22:00 UTC the evening before", () => {
    assert.equal(
      startOfKigaliDay(at("2026-10-02T23:30:00Z")).toISOString(),
      "2026-10-02T22:00:00.000Z",
    );
    assert.equal(
      startOfKigaliDay(at("2026-10-02T09:00:00Z")).toISOString(),
      "2026-10-01T22:00:00.000Z",
    );
  });
});

describe("grantPermissionSchema", () => {
  const valid = {
    studentId: "s1",
    destination: "King Faisal Hospital",
    reason: "Dental appointment",
    departsAt: "2026-10-02T14:00",
    returnsBy: "2026-10-02T18:00",
  };

  test("accepts a complete permission", () => {
    assert.equal(grantPermissionSchema.safeParse(valid).success, true);
  });

  test("the return must come after the departure", () => {
    for (const returnsBy of ["2026-10-02T14:00", "2026-10-02T13:00"]) {
      const result = grantPermissionSchema.safeParse({ ...valid, returnsBy });

      assert.equal(result.success, false);
      assert.deepEqual(result.error?.flatten().fieldErrors.returnsBy, [
        "The return must be after the departure.",
      ]);
    }
  });

  test("blank fields are refused in the form's own words", () => {
    const result = grantPermissionSchema.safeParse({
      studentId: "",
      destination: " ",
      reason: "",
      departsAt: "",
      returnsBy: "",
    });

    assert.equal(result.success, false);
    assert.deepEqual(result.error?.flatten().fieldErrors, {
      studentId: ["Choose a student."],
      destination: ["Say where the student is going."],
      reason: ["Say why the student is going."],
      departsAt: ["Enter when the student leaves."],
      returnsBy: ["Enter when the student is due back."],
    });
  });

  test("text is trimmed", () => {
    const result = grantPermissionSchema.parse({ ...valid, destination: "  Home  " });

    assert.equal(result.destination, "Home");
  });
});

describe("canTextParentLater", () => {
  test("a permission nobody texted about can be texted", () => {
    assert.equal(canTextParentLater(null), true);
  });

  test("a failed text can be tried again", () => {
    assert.equal(canTextParentLater("FAILED"), true);
  });

  test("a text that is pending, sent or delivered is not repeated", () => {
    for (const status of ["PENDING", "SENT", "DELIVERED"]) {
      assert.equal(canTextParentLater(status), false, status);
    }
  });
});

describe("backBySuggestions", () => {
  test("offers +1 h, +3 h, 17:00 and tomorrow 08:00 from the departure", () => {
    assert.deepEqual(backBySuggestions("2026-10-02T09:30"), [
      { label: "+1 hour", value: "2026-10-02T10:30" },
      { label: "+3 hours", value: "2026-10-02T12:30" },
      { label: "End of day (17:00)", value: "2026-10-02T17:00" },
      { label: "Tomorrow 08:00", value: "2026-10-03T08:00" },
    ]);
  });

  test("crosses midnight and month ends", () => {
    assert.deepEqual(
      backBySuggestions("2026-10-31T22:15")?.map((suggestion) => suggestion.value),
      ["2026-10-31T23:15", "2026-11-01T01:15", "2026-11-01T08:00"],
    );
  });

  test("leaves out 17:00 once the departure is after it", () => {
    const labels = backBySuggestions("2026-10-02T18:00")?.map((suggestion) => suggestion.label);
    assert.ok(labels && !labels.includes("End of day (17:00)"));
  });

  test("null until the departure is a complete time", () => {
    assert.equal(backBySuggestions(""), null);
    assert.equal(backBySuggestions("2026-10-02 09:3"), null);
  });
});
