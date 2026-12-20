import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { decisionStanding } from "../../lib/discipline.ts";
import {
  composeDecisionNotice,
  smsDate,
  smsDateTime,
  gsm7Length,
  SMS_MAX_LENGTH,
} from "../../lib/messaging/templates.ts";
import { StudentStatus } from "../../lib/generated/prisma/enums.ts";
import {
  decisionTypeSchema,
  recordDecisionSchema,
  toggleDecisionTypeSchema,
} from "../../lib/schemas/discipline.ts";
import { createStudentSchema } from "../../lib/schemas/students.ts";
import { violationSchema } from "../../lib/schemas/discipline.ts";

describe("decisionStanding", () => {
  test("no red line: clear, whatever the points", () => {
    assert.equal(decisionStanding(0, null, null), "clear");
  });

  test("on or over the line: clear, even with a decision taken earlier", () => {
    assert.equal(decisionStanding(20, 20, null), "clear");
    assert.equal(decisionStanding(25, 20, 12), "clear");
  });

  test("below with no decision this term: needs one", () => {
    assert.equal(decisionStanding(19, 20, null), "needs-decision");
  });

  test("below at the points the decision was taken: decided", () => {
    assert.equal(decisionStanding(15, 20, 15), "decided");
  });

  test("points given back since the decision, still below: decided", () => {
    assert.equal(decisionStanding(18, 20, 15), "decided");
  });

  test("more points lost since the decision: needs a new one", () => {
    assert.equal(decisionStanding(14, 20, 15), "needs-decision");
  });
  test("an open violation decision needs one, with no red line and full points", () => {
    assert.equal(decisionStanding(38, null, null, 1), "needs-decision");
  });

  test("an open violation decision outweighs a red line decision already taken", () => {
    assert.equal(decisionStanding(15, 20, 15, 1), "needs-decision");
  });

  test("with every violation decision taken, the red line decides", () => {
    assert.equal(decisionStanding(38, 20, null, 0), "clear");
  });
});

describe("violationSchema and its decision", () => {
  const base = { name: "Theft", category: "PROPERTY", defaultDeduction: "15" };

  test("no decision chosen is null", () => {
    assert.equal(violationSchema.parse({ ...base, decisionTypeId: "" }).decisionTypeId, null);
    assert.equal(violationSchema.parse(base).decisionTypeId, null);
  });

  test("a chosen decision is kept", () => {
    assert.equal(violationSchema.parse({ ...base, decisionTypeId: "d1" }).decisionTypeId, "d1");
  });

  test("points are still required", () => {
    assert.equal(violationSchema.safeParse({ ...base, defaultDeduction: "0" }).success, false);
  });
});

describe("decisionTypeSchema", () => {
  test("ticks become booleans, unticked ones false", () => {
    assert.deepEqual(
      decisionTypeSchema.parse({ name: " Suspension ", needsDates: "on", isActive: "on" }),
      {
        name: "Suspension",
        expelsStudent: false,
        needsDates: true,
        isActive: true,
      },
    );
  });

  test("a name is required", () => {
    assert.equal(decisionTypeSchema.safeParse({ name: " " }).success, false);
  });

  test("switching sends the state wanted", () => {
    assert.deepEqual(toggleDecisionTypeSchema.parse({ decisionTypeId: "x", isActive: "false" }), {
      decisionTypeId: "x",
      isActive: false,
    });
  });
});

describe("recordDecisionSchema", () => {
  test("blank dates are left out", () => {
    const value = recordDecisionSchema.parse({
      studentId: "s",
      decisionTypeId: "d",
      startsOn: "",
      endsOn: "",
      notes: "",
    });
    assert.equal(value.startsOn, undefined);
    assert.equal(value.endsOn, undefined);
    assert.equal(value.notes, undefined);
  });

  test("an end before the start is refused on the end", () => {
    const result = recordDecisionSchema.safeParse({
      studentId: "s",
      decisionTypeId: "d",
      startsOn: "2026-12-05",
      endsOn: "2026-12-01",
    });
    assert.equal(result.success, false);
    assert.deepEqual(result.error?.issues.map((issue) => issue.path), [["endsOn"]]);
  });

  test("a decision must be chosen", () => {
    assert.equal(recordDecisionSchema.safeParse({ studentId: "s", decisionTypeId: "" }).success, false);
  });
});

describe("the student form and Expelled", () => {
  const base = { name: "Uwase Aline", parent1Name: "Uwase" };

  test("Expelled cannot be chosen on the form", () => {
    assert.equal(
      createStudentSchema.safeParse({ ...base, status: StudentStatus.EXPELLED }).success,
      false,
    );
  });

  test("the other statuses still can", () => {
    assert.equal(
      createStudentSchema.safeParse({ ...base, status: StudentStatus.TRANSFERRED }).success,
      true,
    );
  });
});

describe("composeDecisionNotice", () => {
  const base = {
    schoolName: "GS Kigali Example",
    contactPhone: "0788000000",
    studentName: "Uwase Aline",
    decisionName: "Guhagarikwa by'agateganyo",
    startsOn: null,
    endsOn: null,
    points: 12,
  };

  test("names the student, the decision and the points, then the sender's number", () => {
    const text = composeDecisionNotice(base);

    assert.equal(
      text,
      "GS Kigali Example: Umunyeshuri Uwase Aline yafatiwe icyemezo: Guhagarikwa by'agateganyo. " +
        "Amanota asigaje: 12/40.\nTel: 0788000000",
    );
  });

  test("dates appear only as a pair", () => {
    assert.match(
      composeDecisionNotice({ ...base, startsOn: "3 Dec", endsOn: "7 Dec" }),
      /, kuva 3 Dec kugeza 7 Dec\./,
    );
    assert.doesNotMatch(composeDecisionNotice({ ...base, startsOn: "3 Dec" }), /kuva/);
  });

  test("never more than one SMS, and a cut keeps the Tel line", () => {
    const text = composeDecisionNotice({
      ...base,
      schoolName: "Groupe Scolaire Notre Dame de la Paix Example",
      studentName: "Ndayishimiye Jean Bosco Emmanuel",
      decisionName: "Guhagarikwa by'agateganyo mu gihe cy'ibyumweru bibiri",
      startsOn: "13 Dec",
      endsOn: "27 Dec",
    });

    assert.ok((gsm7Length(text) ?? Infinity) <= SMS_MAX_LENGTH);
    assert.ok(text.endsWith("\nTel: 0788000000"));
  });
});

describe("dates in texts are numbers only", () => {
  test("a calendar day: DD/MM/YYYY, read in UTC", () => {
    assert.equal(smsDate(new Date("2026-11-03T00:00:00Z")), "03/11/2026");
  });

  test("a moment: DD/MM/YYYY HH:MM in Kigali time, across midnight", () => {
    // 23:30 UTC is 01:30 the next day in Kigali (UTC+2).
    assert.equal(smsDateTime(new Date("2026-11-03T23:30:00Z")), "04/11/2026 01:30");
  });
});

describe("a decision text too long for its points", () => {
  test("leaves the points sentence out whole, keeping the decision and its dates", () => {
    const text = composeDecisionNotice({
      schoolName: "GS Kigali Example",
      contactPhone: "0788000000",
      studentName: "Mugisha Eric",
      decisionName: "Guhagarikwa by'agateganyo",
      startsOn: "03/12/2026",
      endsOn: "07/12/2026",
      points: 9,
    });

    assert.equal(
      text,
      "GS Kigali Example: Umunyeshuri Mugisha Eric yafatiwe icyemezo: Guhagarikwa by'agateganyo, " +
        "kuva 03/12/2026 kugeza 07/12/2026.\nTel: 0788000000",
    );
  });
});
