import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  OTHER_REASON_OPTION,
  classDeductionKey,
  summariseClassDeduction,
} from "../../lib/discipline.ts";
import { agreedToClassSms, planClassSms } from "../../lib/messaging/class-notice.ts";
import {
  CLASS_DEDUCTION_MAX_STUDENTS,
  classViolationSchema,
  editClassDeductionSchema,
} from "../../lib/schemas/discipline.ts";

const day = new Date("2026-11-10T00:00:00.000Z");
const record = (changes: Partial<Parameters<typeof summariseClassDeduction>[0][number]> = {}) => ({
  violationName: "Noise in class",
  occurredAt: day,
  pointsDeducted: 2,
  ...changes,
});

describe("summariseClassDeduction", () => {
  test("records that agree give one violation, date and figure", () => {
    assert.deepEqual(summariseClassDeduction([record(), record(), record()]), {
      students: 3,
      violationName: "Noise in class",
      occurredAt: day,
      points: 2,
      notes: null,
    });
  });

  test("the same day as another Date object still agrees", () => {
    const summary = summariseClassDeduction([record(), record({ occurredAt: new Date(day) })]);

    assert.equal(summary.occurredAt?.getTime(), day.getTime());
  });

  test("an edited record blanks only the detail it changed", () => {
    const summary = summariseClassDeduction([record(), record({ pointsDeducted: 1 })]);

    assert.equal(summary.points, null);
    assert.equal(summary.violationName, "Noise in class");
    assert.equal(summary.students, 2);
  });

  test("a record lowered to 0 is a figure, not a missing one", () => {
    assert.equal(summariseClassDeduction([record({ pointsDeducted: 0 })]).points, 0);
  });

  test("no records left is no students and no details", () => {
    assert.deepEqual(summariseClassDeduction([]), {
      students: 0,
      violationName: null,
      occurredAt: null,
      points: null,
      notes: null,
    });
  });

  test("a reason every record carries is given", () => {
    const records = [record({ notes: "Deliberation" }), record({ notes: "Deliberation" })];

    assert.equal(summariseClassDeduction(records).notes, "Deliberation");
  });

  test("a note changed on one record is no longer the class's", () => {
    const records = [record({ notes: "Deliberation" }), record({ notes: "Deliberation, appealed" })];

    assert.equal(summariseClassDeduction(records).notes, null);
    assert.equal(summariseClassDeduction([record({ notes: "Deliberation" }), record()]).notes, null);
  });
});

describe("classDeductionKey", () => {
  test("another date or violation is another key", () => {
    const key = classDeductionKey("v1", "2026-11-10");

    assert.notEqual(key, classDeductionKey("v1", "2026-11-11"));
    assert.notEqual(key, classDeductionKey("v2", "2026-11-10"));
    assert.equal(key, classDeductionKey("v1", "2026-11-10"));
  });
});

describe("planClassSms", () => {
  test("one SMS for each student whose Parent 1 has a Rwandan mobile", () => {
    const plan = planClassSms(["0788123456", "+250722000111", "0733 555 444"], 50);

    assert.deepEqual(plan, { messages: 3, withoutNumber: 0, balance: 50 });
  });

  test("a missing, blank, landline or mistyped number is not counted", () => {
    const plan = planClassSms(["0788123456", null, "", "0252123456", "12345"], 10);

    assert.equal(plan.messages, 1);
    assert.equal(plan.withoutNumber, 4);
  });

  test("siblings sharing a number are texted once each", () => {
    assert.equal(planClassSms(["0788123456", "0788123456"], 10).messages, 2);
  });

  test("nobody to text is none", () => {
    assert.deepEqual(planClassSms([null, null], 7), { messages: 0, withoutNumber: 2, balance: 7 });
  });

  test("only the count shown is an agreement", () => {
    const plan = planClassSms(["0788123456", "0788123457"], 10);

    assert.equal(agreedToClassSms(plan, "2"), true);
    assert.equal(agreedToClassSms(plan, "3"), false);
    assert.equal(agreedToClassSms(plan, undefined), false);
    assert.equal(agreedToClassSms(plan, ""), false);
    assert.equal(agreedToClassSms(plan, "true"), false);
  });
});

describe("editClassDeductionSchema", () => {
  const form = { violationId: "v1", occurredAt: "2026-11-10", pointsDeducted: "2", notes: "" };

  test("takes the record's fields and no students", () => {
    const parsed = editClassDeductionSchema.parse({ ...form, studentIds: ["s1"] });

    assert.equal(parsed.pointsDeducted, 2);
    assert.equal(parsed.notes, undefined);
    assert.equal("studentIds" in parsed, false);
  });

  test("a written reason keeps its rules when edited", () => {
    const reason = { ...form, violationId: OTHER_REASON_OPTION };

    assert.equal(editClassDeductionSchema.safeParse(reason).success, false);
    assert.equal(
      editClassDeductionSchema.safeParse({ ...reason, notes: "Deliberation", pointsDeducted: "0" })
        .success,
      false,
    );
    assert.equal(
      editClassDeductionSchema.safeParse({ ...reason, notes: "Deliberation", pointsDeducted: "4" })
        .success,
      true,
    );
  });

  test("a blank date or blank points is refused", () => {
    assert.equal(editClassDeductionSchema.safeParse({ ...form, occurredAt: "" }).success, false);
    assert.equal(editClassDeductionSchema.safeParse({ ...form, pointsDeducted: "" }).success, false);
  });
});

describe("classViolationSchema", () => {
  const form = {
    violationId: "v1",
    occurredAt: "2026-11-10",
    pointsDeducted: "2",
    notes: "",
    studentIds: ["s1", "s2"],
  };

  test("accepts the form as it is posted", () => {
    const parsed = classViolationSchema.parse(form);

    assert.equal(parsed.pointsDeducted, 2);
    assert.equal(parsed.notes, undefined);
    assert.deepEqual(parsed.studentIds, ["s1", "s2"]);
    assert.equal(parsed.confirmDuplicate, undefined);
  });

  test("nobody ticked is refused in its own words", () => {
    const result = classViolationSchema.safeParse({ ...form, studentIds: [] });

    assert.equal(result.success, false);
    assert.equal(result.error?.flatten().fieldErrors.studentIds?.[0], "Tick at least one student.");
  });

  test("blank points are missing, not 0", () => {
    assert.equal(classViolationSchema.safeParse({ ...form, pointsDeducted: "" }).success, false);
  });

  test("more students than any class holds is refused", () => {
    const studentIds = Array.from({ length: CLASS_DEDUCTION_MAX_STUDENTS + 1 }, (_, i) => `s${i}`);

    assert.equal(classViolationSchema.safeParse({ ...form, studentIds }).success, false);
  });

  describe("a written reason instead of a violation", () => {
    const reason = { ...form, violationId: OTHER_REASON_OPTION, pointsDeducted: "5", notes: "Deliberation" };
    const errorsOf = (value: unknown) =>
      classViolationSchema.safeParse(value).error?.flatten().fieldErrors ?? {};

    test("is accepted with its reason and points", () => {
      const parsed = classViolationSchema.parse(reason);

      assert.equal(parsed.notes, "Deliberation");
      assert.equal(parsed.pointsDeducted, 5);
    });

    test("needs the reason written", () => {
      assert.deepEqual(errorsOf({ ...reason, notes: "" }).notes, [
        "Write the reason, such as Deliberation.",
      ]);
      assert.equal(classViolationSchema.safeParse({ ...reason, notes: "   " }).success, false);
    });

    test("needs at least one point, and no more than 40", () => {
      assert.deepEqual(errorsOf({ ...reason, pointsDeducted: "0" }).pointsDeducted, [
        "Enter at least 1 point.",
      ]);
      assert.equal(classViolationSchema.safeParse({ ...reason, pointsDeducted: "41" }).success, false);
      assert.equal(classViolationSchema.safeParse({ ...reason, pointsDeducted: "40" }).success, true);
    });

    test("a violation still needs neither a note nor a point", () => {
      assert.equal(classViolationSchema.safeParse({ ...form, pointsDeducted: "0" }).success, true);
    });
  });

  test("texting parents is off unless asked for, and it cannot name one student", () => {
    const parsed = classViolationSchema.parse({ ...form, notifyGuardian: "true", studentId: "s9" });

    assert.equal(parsed.notifyGuardians, false);
    assert.equal(parsed.confirmSms, undefined);
    assert.equal("notifyGuardian" in parsed, false);
    assert.equal("studentId" in parsed, false);
  });

  test("texting parents, with the count agreed to", () => {
    const parsed = classViolationSchema.parse({ ...form, notifyGuardians: "true", confirmSms: "38" });

    assert.equal(parsed.notifyGuardians, true);
    assert.equal(parsed.confirmSms, "38");
  });
});
