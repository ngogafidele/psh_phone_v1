/**
 * The Zod schemas shared by the forms and the Server Actions.
 *
 * These are the server's actual control, not just form feedback, so the tests
 * check both halves: bad input is refused with the message the form shows, and
 * what the client must never decide (points, terms, school ids) is stripped.
 */

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { z } from "zod";

import {
  LeaveStatus,
  StaffAssignmentRole,
  StaffAttendanceStatus,
} from "../../lib/generated/prisma/enums.ts";
import {
  changePasswordSchema,
  credentialsSchema,
  usernameSchema,
} from "../../lib/schemas/auth.ts";
import {
  recordViolationSchema,
  toUtcDate,
  violationSchema,
} from "../../lib/schemas/discipline.ts";
import {
  broadcastSchema,
  broadcastSchemaFor,
  creditDecisionSchema,
  creditRequestSchema,
} from "../../lib/schemas/messaging.ts";
import {
  createSchoolSchema,
  schoolClassificationSchema,
  schoolProfileSchema,
  slugify,
} from "../../lib/schemas/school.ts";
import { termDatesSchema } from "../../lib/schemas/calendar.ts";
import {
  createAssignmentSchema,
  createLeaveRequestSchema,
  createStaffMemberSchema,
  decideLeaveRequestSchema,
  recordAttendanceSchema,
  updateStaffMemberSchema,
} from "../../lib/schemas/staff.ts";
import {
  createClassSchema,
  createStudentSchema,
  importStudentSchema,
  searchStudentsSchema,
  updateStudentSchema,
} from "../../lib/schemas/students.ts";

/** The messages a failed parse reports for one field. */
function errorsFor(schema: z.ZodType, input: unknown, field: string): string[] {
  const result = schema.safeParse(input);

  assert.equal(result.success, false, `expected ${JSON.stringify(input)} to be refused`);

  return result.error!.issues
    .filter((issue) => issue.path.join(".") === field)
    .map((issue) => issue.message);
}

/** The form as it is posted with one field missing — an unticked checkbox. */
function without<T extends object>(form: T, key: keyof T) {
  const copy: Partial<T> = { ...form };
  delete copy[key];
  return copy;
}

function parsed<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);

  assert.ok(result.success, JSON.stringify(result.error?.issues));

  return result.data;
}

// ---------------------------------------------------------------------------

// Changed 2026-10-20 with usernames: the field is `identifier` and takes a
// username or an email, so it no longer insists on an email's shape.
describe("credentialsSchema", () => {
  test("normalises an email before it is looked up", () => {
    const data = parsed(credentialsSchema, {
      identifier: "  Admin@KigaliHeights.demo ",
      password: "x",
    });

    assert.equal(data.identifier, "admin@kigaliheights.demo");
  });

  test("takes a username, lower-cased", () => {
    assert.equal(
      parsed(credentialsSchema, { identifier: " Jean.Mugisha ", password: "x" }).identifier,
      "jean.mugisha",
    );
  });

  test("refuses an empty name and an empty password", () => {
    assert.deepEqual(errorsFor(credentialsSchema, { identifier: " ", password: "x" }, "identifier"), [
      "Enter your username or email.",
    ]);
    assert.deepEqual(
      errorsFor(credentialsSchema, { identifier: "a@b.rw", password: "" }, "password"),
      ["Enter your password."],
    );
  });
});

describe("usernameSchema", () => {
  test("accepts letters, digits, dots and underscores, lower-cased", () => {
    assert.equal(usernameSchema.parse(" Jean.Mugisha_2 "), "jean.mugisha_2");
  });

  test("refuses what the database CHECK refuses", () => {
    for (const bad of ["ab", "a".repeat(31), "jean mugisha", "jean@school", "jéan", "jean-m"]) {
      assert.ok(!usernameSchema.safeParse(bad).success, bad);
    }
  });
});

describe("changePasswordSchema", () => {
  const valid = {
    currentPassword: "Temporary-Password-1",
    newPassword: "a-much-better-passphrase",
    confirmPassword: "a-much-better-passphrase",
  };

  test("accepts a new, confirmed password of 8+ characters", () => {
    parsed(changePasswordSchema, valid);
    parsed(changePasswordSchema, { ...valid, newPassword: "eight-ch", confirmPassword: "eight-ch" });
  });

  test("needs at least 8 characters", () => {
    assert.ok(
      errorsFor(
        changePasswordSchema,
        { ...valid, newPassword: "seven-c", confirmPassword: "seven-c" },
        "newPassword",
      ).includes("Use at least 8 characters."),
    );
  });

  test("the confirmation must match", () => {
    assert.deepEqual(
      errorsFor(changePasswordSchema, { ...valid, confirmPassword: "something-else-entirely" }, "confirmPassword"),
      ["The two passwords do not match."],
    );
  });

  test("the new password must differ from the current one", () => {
    const same = valid.currentPassword;

    assert.deepEqual(
      errorsFor(changePasswordSchema, { ...valid, newPassword: same, confirmPassword: same }, "newPassword"),
      ["Choose a different password from the current one."],
    );
  });
});

// ---------------------------------------------------------------------------

describe("violationSchema", () => {
  const form = {
    name: "Late arrival",
    category: "ATTENDANCE",
    defaultDeduction: "3",
    isActive: "on",
  };

  test("coerces the deduction and the checkbox from form strings", () => {
    const data = parsed(violationSchema, form);

    assert.equal(data.defaultDeduction, 3);
    assert.equal(data.isActive, true);
    assert.equal(data.description, undefined);
  });

  test("an empty description is stored as absent", () => {
    assert.equal(parsed(violationSchema, { ...form, description: "   " }).description, undefined);
  });

  test("a deduction is a whole number from 1 to 40", () => {
    const field = "defaultDeduction";

    assert.deepEqual(errorsFor(violationSchema, { ...form, [field]: "0" }, field), [
      "A violation must deduct at least one point.",
    ]);
    assert.deepEqual(errorsFor(violationSchema, { ...form, [field]: "41" }, field), [
      "A single violation cannot cost more than the full 40 points.",
    ]);
    assert.deepEqual(errorsFor(violationSchema, { ...form, [field]: "2.5" }, field), [
      "Points must be a whole number.",
    ]);
  });

  test("refuses an unknown category", () => {
    assert.deepEqual(errorsFor(violationSchema, { ...form, category: "NOPE" }, "category"), [
      "Choose a category.",
    ]);
  });

  // An unticked Base UI checkbox submits no key at all (it only adds a hidden
  // input when `uncheckedValue` is set, and the violation dialog sets none).
  // This once failed with "expected nonoptional" and blocked the save.
  test("an unticked Active checkbox (key absent) reads as inactive", () => {
    assert.equal(parsed(violationSchema, without(form, "isActive")).isActive, false);
  });

  test("the checkbox still accepts the values a form can send", () => {
    assert.equal(parsed(violationSchema, { ...form, isActive: "true" }).isActive, true);
    assert.equal(parsed(violationSchema, { ...form, isActive: "false" }).isActive, false);
    assert.equal(violationSchema.safeParse({ ...form, isActive: "yes" }).success, false);
  });
});

describe("recordViolationSchema", () => {
  const form = {
    studentId: "student-1",
    violationId: "violation-1",
    occurredAt: "2026-09-28",
    pointsDeducted: "3",
  };

  test("accepts an ISO date from a date input", () => {
    parsed(recordViolationSchema, form);
  });

  // A recorder may lower the deduction, down to 0; the action caps it at the
  // violation's configured deduction.
  test("accepts a deduction of 0", () => {
    assert.equal(
      parsed(recordViolationSchema, { ...form, pointsDeducted: "0" }).pointsDeducted,
      0,
    );
  });

  test("refuses a blank deduction rather than reading it as 0", () => {
    assert.deepEqual(
      errorsFor(recordViolationSchema, { ...form, pointsDeducted: "" }, "pointsDeducted"),
      ["Enter the points to deduct."],
    );
  });

  test("refuses a negative, fractional or over-40 deduction", () => {
    assert.deepEqual(
      errorsFor(recordViolationSchema, { ...form, pointsDeducted: "-1" }, "pointsDeducted"),
      ["Points cannot be below 0."],
    );
    assert.deepEqual(
      errorsFor(recordViolationSchema, { ...form, pointsDeducted: "2.5" }, "pointsDeducted"),
      ["Points must be a whole number."],
    );
    assert.deepEqual(
      errorsFor(recordViolationSchema, { ...form, pointsDeducted: "41" }, "pointsDeducted"),
      ["A single violation cannot cost more than the full 40 points."],
    );
  });

  test("refuses a date in any other shape", () => {
    assert.deepEqual(
      errorsFor(recordViolationSchema, { ...form, occurredAt: "28/09/2026" }, "occurredAt"),
      ["Enter a valid date."],
    );
  });

  // The term and recorder are worked out on the server, never submitted.
  test("drops a client-supplied term or recorder", () => {
    const data = parsed(recordViolationSchema, {
      ...form,
      termId: "another-schools-term",
      recordedById: "someone-else",
    });

    assert.ok(!("termId" in data));
    assert.ok(!("recordedById" in data));
  });

  test("toUtcDate reads the date as UTC midnight", () => {
    assert.equal(toUtcDate("2026-09-28").toISOString(), "2026-09-28T00:00:00.000Z");
  });
});

// ---------------------------------------------------------------------------

describe("slugify", () => {
  test("strips accents rather than losing the letter", () => {
    assert.equal(slugify("Lycée de Kigali!"), "lycee-de-kigali");
  });

  test("collapses separators and trims hyphens from the ends", () => {
    assert.equal(slugify("  --Kigali   Heights--Academy--  "), "kigali-heights-academy");
  });

  test("stops at 60 characters without leaving a trailing hyphen", () => {
    const slug = slugify(`${"x".repeat(59)} yz`);

    assert.ok(slug.length <= 60);
    assert.ok(!slug.endsWith("-"));
  });
});

describe("createSchoolSchema", () => {
  const form = {
    name: "Kigali Heights Academy",
    slug: "Kigali-Heights",
    location: "Kigali",
    studentNumberPrefix: " kha ",
    category: "GENERAL_EDUCATION",
    hasPrimary: "on",
    residency: "DAY",
    adminName: "Beatrice Uwimana",
    adminEmail: "Admin@KigaliHeights.demo",
  };

  test("normalises the slug, prefix and email; an absent checkbox is false", () => {
    const data = parsed(createSchoolSchema, form);

    assert.equal(data.slug, "kigali-heights");
    assert.equal(data.studentNumberPrefix, "KHA");
    assert.equal(data.adminEmail, "admin@kigaliheights.demo");
    assert.equal(data.hasPrimary, true);
    assert.equal(data.hasSecondary, false);
  });

  test("the administrator needs an email or a Rwandan mobile", () => {
    assert.deepEqual(errorsFor(createSchoolSchema, without(form, "adminEmail"), "adminEmail"), [
      "Give an email or a Rwandan mobile number, so the account link can be sent.",
    ]);
  });

  test("a mobile alone will do, stored in international form", () => {
    const data = parsed(createSchoolSchema, {
      ...without(form, "adminEmail"),
      adminPhone: "0788 123 456",
    });

    assert.equal(data.adminEmail, undefined);
    assert.equal(data.adminPhone, "+250788123456");
  });

  test("a landline is refused as the administrator's mobile", () => {
    assert.deepEqual(
      errorsFor(createSchoolSchema, { ...form, adminPhone: "0252 123 456" }, "adminPhone"),
      ["Enter a Rwandan mobile number, such as 0788 123 456."],
    );
  });

  test("a General Education school must run at least one section", () => {
    assert.deepEqual(errorsFor(createSchoolSchema, without(form, "hasPrimary"), "hasPrimary"), [
      "Choose at least one of Nursery, Primary and Secondary.",
    ]);
  });

  test("nursery alone is a section", () => {
    const data = parsed(createSchoolSchema, { ...without(form, "hasPrimary"), hasNursery: "on" });

    assert.equal(data.hasNursery, true);
  });

  test("a TVET school needs no section", () => {
    const data = parsed(createSchoolSchema, { ...without(form, "hasPrimary"), category: "TVET" });

    assert.equal(data.category, "TVET");
  });

  test("the classification must be one of the two", () => {
    assert.deepEqual(errorsFor(createSchoolSchema, { ...form, category: "UNIVERSITY" }, "category"), [
      "Choose General Education or TVET.",
    ]);
    assert.ok(errorsFor(createSchoolSchema, without(form, "category"), "category").length > 0);
  });

  test("the student number prefix is 2–6 letters only", () => {
    const field = "studentNumberPrefix";

    assert.deepEqual(errorsFor(createSchoolSchema, { ...form, [field]: "KH1" }, field), [
      "Use letters only.",
    ]);
    assert.ok(
      errorsFor(createSchoolSchema, { ...form, [field]: "K" }, field).includes(
        "Enter a student ID prefix.",
      ),
    );
    assert.ok(
      errorsFor(createSchoolSchema, { ...form, [field]: "KIGALIH" }, field).includes(
        "Keep the prefix to 6 characters or fewer.",
      ),
    );
  });

  test("a slug uses lowercase letters, numbers and single hyphens", () => {
    for (const slug of ["bad slug", "double--hyphen", "-leading"]) {
      assert.deepEqual(errorsFor(createSchoolSchema, { ...form, slug }, "slug"), [
        "Use lowercase letters, numbers and single hyphens.",
      ], slug);
    }
  });

  // The client never chooses the type or the admin's password.
  test("drops a client-supplied type or password", () => {
    const data = parsed(createSchoolSchema, { ...form, type: "SECONDARY", password: "x" });

    assert.ok(!("type" in data));
    assert.ok(!("password" in data));
  });
});

// ---------------------------------------------------------------------------

describe("createAssignmentSchema", () => {
  const base = { staffMemberId: "staff-1", classId: "class-1" };

  test("a class teacher post takes no subject", () => {
    assert.deepEqual(
      errorsFor(
        createAssignmentSchema,
        { ...base, role: StaffAssignmentRole.CLASS_TEACHER, subjectId: "math" },
        "subjectId",
      ),
      ["A class teacher post covers the whole class — leave the subject blank."],
    );
  });

  test("a subject teacher post needs a subject", () => {
    assert.deepEqual(
      errorsFor(
        createAssignmentSchema,
        { ...base, role: StaffAssignmentRole.SUBJECT_TEACHER, subjectId: "" },
        "subjectId",
      ),
      ["Choose the subject being taught."],
    );
  });

  test("an empty subject from the form is stored as absent", () => {
    const data = parsed(createAssignmentSchema, {
      ...base,
      role: StaffAssignmentRole.CLASS_TEACHER,
      subjectId: "",
    });

    assert.equal(data.subjectId, undefined);
  });

  test("drops a client-supplied subjectSchoolId", () => {
    const data = parsed(createAssignmentSchema, {
      ...base,
      role: StaffAssignmentRole.SUBJECT_TEACHER,
      subjectId: "math",
      subjectSchoolId: "another-school",
    });

    assert.ok(!("subjectSchoolId" in data));
  });
});

describe("recordAttendanceSchema", () => {
  const base = { staffMemberId: "staff-1", date: "2026-09-28" };

  test("a late record carries its minutes as a number", () => {
    const data = parsed(recordAttendanceSchema, {
      ...base,
      status: StaffAttendanceStatus.LATE,
      minutesLate: "15",
    });

    assert.equal(data.minutesLate, 15);
  });

  test("a late record must say how late", () => {
    assert.deepEqual(
      errorsFor(recordAttendanceSchema, { ...base, status: StaffAttendanceStatus.LATE, minutesLate: "" }, "minutesLate"),
      ["Record how many minutes late."],
    );
  });

  test("minutes late only apply to a late record", () => {
    assert.deepEqual(
      errorsFor(recordAttendanceSchema, { ...base, status: StaffAttendanceStatus.PRESENT, minutesLate: "5" }, "minutesLate"),
      ["Minutes late only apply to a late record."],
    );
  });

  test("minutes late are a whole number from 1 to 600", () => {
    for (const minutesLate of ["0", "601", "2.5", "soon"]) {
      assert.ok(
        errorsFor(recordAttendanceSchema, { ...base, status: StaffAttendanceStatus.LATE, minutesLate }, "minutesLate").includes(
          "Enter the minutes late as a whole number above zero.",
        ),
        minutesLate,
      );
    }
  });
});

describe("leave requests", () => {
  test("leave cannot end before it starts", () => {
    assert.deepEqual(
      errorsFor(
        createLeaveRequestSchema,
        { staffMemberId: "staff-1", type: "ANNUAL", startDate: "2026-10-05", endDate: "2026-10-01" },
        "endDate",
      ),
      ["Leave cannot end before it starts."],
    );
  });

  test("a one-day leave is allowed", () => {
    parsed(createLeaveRequestSchema, {
      staffMemberId: "staff-1",
      type: "SICK",
      startDate: "2026-10-01",
      endDate: "2026-10-01",
    });
  });

  test("a decision is approve or reject, never cancel", () => {
    parsed(decideLeaveRequestSchema, { leaveRequestId: "leave-1", decision: LeaveStatus.APPROVED });

    assert.deepEqual(
      errorsFor(decideLeaveRequestSchema, { leaveRequestId: "leave-1", decision: LeaveStatus.CANCELLED }, "decision"),
      ["Choose approve or reject."],
    );
  });
});

describe("updateStaffMemberSchema", () => {
  const form = {
    name: "Uwase Aline",
    gender: "FEMALE",
    dateOfBirth: "",
    phone: "",
    email: "",
    position: "TEACHER",
    employmentType: "FULL_TIME",
    department: "",
    qualification: "",
    hireDate: "2026-09-01",
    status: "ACTIVE",
    endDate: "",
  };

  test("takes the same fields as adding, plus a status", () => {
    const data = parsed(updateStaffMemberSchema, { ...form, email: " Aline@School.RW " });

    assert.equal(data.status, "ACTIVE");
    assert.equal(data.email, "aline@school.rw");
    assert.equal(data.endDate, undefined);
  });

  test("having left needs an end date, on or after the hire date", () => {
    assert.deepEqual(errorsFor(updateStaffMemberSchema, { ...form, status: "RESIGNED" }, "endDate"), [
      "Enter the day they left.",
    ]);
    assert.deepEqual(
      errorsFor(updateStaffMemberSchema, { ...form, status: "RETIRED", endDate: "2026-08-31" }, "endDate"),
      ["The end date cannot be before the hire date."],
    );
    assert.equal(
      parsed(updateStaffMemberSchema, { ...form, status: "RETIRED", endDate: "2026-09-01" }).endDate,
      "2026-09-01",
    );
  });

  test("an end date with any other status is dropped", () => {
    for (const status of ["ACTIVE", "ON_LEAVE", "SUSPENDED"]) {
      assert.equal(parsed(updateStaffMemberSchema, { ...form, status, endDate: "2027-01-10" }).endDate, undefined);
    }
  });

  // 2026-12-11: Other needs its title typed in, in both forms.
  test("Other needs a typed position title; other positions drop it", () => {
    assert.deepEqual(errorsFor(updateStaffMemberSchema, { ...form, position: "OTHER" }, "positionOther"), [
      "Type the position.",
    ]);
    assert.deepEqual(
      errorsFor(createStaffMemberSchema, { ...form, position: "OTHER", positionOther: "   " }, "positionOther"),
      ["Type the position."],
    );
    assert.equal(parsed(createStaffMemberSchema, { ...form, position: "OTHER", positionOther: " Driver " }).positionOther, "Driver");
    assert.equal(parsed(updateStaffMemberSchema, { ...form, position: "BURSAR", positionOther: "Driver" }).positionOther, undefined);
    assert.equal(
      errorsFor(updateStaffMemberSchema, { ...form, position: "OTHER", positionOther: "x".repeat(61) }, "positionOther").length,
      1,
      "at most 60 characters",
    );
  });

  test("refuses an unknown status, and takes no login choice", () => {
    assert.deepEqual(errorsFor(updateStaffMemberSchema, { ...form, status: "FIRED" }, "status"), [
      "Choose a status.",
    ]);
    assert.equal("createLogin" in parsed(updateStaffMemberSchema, { ...form, createLogin: "on" }), false);
  });
});

describe("createStaffMemberSchema", () => {
  const form = {
    name: "Uwase Aline",
    gender: "FEMALE",
    dateOfBirth: "",
    phone: "",
    email: "",
    position: "TEACHER",
    employmentType: "FULL_TIME",
    department: "",
    qualification: "",
    hireDate: "2026-09-01",
  };

  test("a profile without a login needs no email", () => {
    const data = parsed(createStaffMemberSchema, form);

    assert.equal(data.createLogin, false);
    assert.equal(data.email, undefined);
    assert.equal(data.dateOfBirth, undefined);
  });

  // Changed 2026-10-20 with usernames: a login needs somewhere to send its
  // link — an email or a Rwandan mobile — not an email to sign in with.
  test("a login needs an email or a Rwandan mobile", () => {
    assert.deepEqual(
      errorsFor(createStaffMemberSchema, { ...form, createLogin: "on" }, "email"),
      ["Give an email or a Rwandan mobile number, so the account link can be sent."],
    );
    assert.equal(
      errorsFor(createStaffMemberSchema, { ...form, createLogin: "on", phone: "0252 123 456" }, "email")
        .length,
      1,
      "a landline cannot receive the link",
    );
  });

  test("a Rwandan mobile is enough for a login", () => {
    const data = parsed(createStaffMemberSchema, {
      ...form,
      createLogin: "on",
      phone: "0788 123 456",
    });

    assert.equal(data.createLogin, true);
    assert.equal(data.email, undefined);
  });

  test("the login email is normalised before it is looked up", () => {
    const data = parsed(createStaffMemberSchema, {
      ...form,
      createLogin: "on",
      email: "  Aline.Uwase@Kigali.demo ",
    });

    assert.equal(data.createLogin, true);
    assert.equal(data.email, "aline.uwase@kigali.demo");
  });

  test("the hire date is required", () => {
    assert.equal(
      errorsFor(createStaffMemberSchema, without(form, "hireDate"), "hireDate").length,
      1,
    );
  });

  test("the staff number, role, status and school are never accepted", () => {
    const data = parsed(createStaffMemberSchema, {
      ...form,
      staffNumber: "KHA-STF-0001",
      role: "SCHOOL_ADMIN",
      status: "RETIRED",
      schoolId: "another-school",
    });

    for (const key of ["staffNumber", "role", "status", "schoolId"]) {
      assert.equal(key in data, false, key);
    }
  });
});

// ---------------------------------------------------------------------------

describe("broadcastSchema", () => {
  test("the body is sent as composed: trimmed and folded to GSM-7", () => {
    const data = parsed(broadcastSchema, { body: "  Meeting – Friday  ", studentIds: ["s1"] });

    assert.equal(data.body, "Meeting - Friday");
  });

  test("an empty or whitespace message is refused", () => {
    assert.deepEqual(errorsFor(broadcastSchema, { body: "  \r\n ", studentIds: ["s1"] }, "body"), [
      "Write the message first.",
    ]);
  });

  test("at most three SMS parts", () => {
    parsed(broadcastSchema, { body: "a".repeat(459), studentIds: ["s1"] });

    assert.deepEqual(errorsFor(broadcastSchema, { body: "a".repeat(460), studentIds: ["s1"] }, "body"), [
      "Keep the message to 3 SMS or fewer.",
    ]);
  });

  test("needs at least one student", () => {
    assert.deepEqual(errorsFor(broadcastSchema, { body: "Hello", studentIds: [] }, "studentIds"), [
      "Choose at least one student's parent.",
    ]);
  });

  test("the sender's number is part of the message and of its length", () => {
    const withNumber = broadcastSchemaFor("0788123456");
    // "\nTel: 0788123456" is 16 units: 443 + 16 = 459, the most three parts hold.
    const data = parsed(withNumber, { body: "a".repeat(443), studentIds: ["s1"] });

    assert.ok(data.body.endsWith("\nTel: 0788123456"));
    assert.deepEqual(errorsFor(withNumber, { body: "a".repeat(444), studentIds: ["s1"] }, "body"), [
      "Keep the message to 3 SMS or fewer.",
    ]);
  });
});

describe("SMS credit", () => {
  test("a request is a whole number of SMS from 1 to 100,000", () => {
    assert.equal(parsed(creditRequestSchema, { quantity: "250" }).quantity, 250);

    for (const quantity of ["0", "100001", "12.5"]) {
      assert.equal(creditRequestSchema.safeParse({ quantity }).success, false, quantity);
    }
  });

  test("an empty note is stored as absent", () => {
    assert.equal(parsed(creditRequestSchema, { quantity: "10", note: "  " }).note, undefined);
  });

  test("approving may grant a different amount", () => {
    const data = parsed(creditDecisionSchema, {
      requestId: "r1",
      decision: "approve",
      approvedQuantity: "80",
    });

    assert.equal(data.decision === "approve" && data.approvedQuantity, 80);
  });

  test("rejecting needs a reason the school can read", () => {
    assert.deepEqual(
      errorsFor(creditDecisionSchema, { requestId: "r1", decision: "reject", decisionNote: " " }, "decisionNote"),
      ["Say why, so the school knows what to do next."],
    );
  });
});

// ---------------------------------------------------------------------------

describe("createStudentSchema", () => {
  // The registration form posts every field, empty ones as "". The Excel
  // import shapes each row the same way, so both get these messages.
  const form = {
    name: "Uwase Aline",
    gender: "FEMALE",
    dateOfBirth: "2014-01-31",
    admissionDate: "2026-09-01",
    phone: "",
    email: "",
    parent1Name: "Mukamana Marie",
    parent1Phone: "0788123456",
    parent2Name: "",
    parent2Phone: "",
  };

  test("empty optional fields are stored as absent", () => {
    const data = parsed(createStudentSchema, form);

    assert.equal(data.phone, undefined);
    assert.equal(data.email, undefined);
    assert.equal(data.parent2Name, undefined);
    assert.equal(data.parent2Phone, undefined);
  });

  test("the name is trimmed and its spaces collapsed", () => {
    assert.equal(
      parsed(createStudentSchema, { ...form, name: "  Uwase   Aline  Marie " }).name,
      "Uwase Aline Marie",
    );
  });

  test("a second parent is kept when given", () => {
    const data = parsed(createStudentSchema, {
      ...form,
      parent2Name: "Habimana Eric",
      parent2Phone: "0788999000",
    });
    assert.equal(data.parent2Name, "Habimana Eric");
    assert.equal(data.parent2Phone, "0788999000");
  });

  test("the address levels are optional, trimmed, and absent when blank", () => {
    const blank = parsed(createStudentSchema, { ...form, district: "", sector: "", cell: "", village: "" });
    assert.equal(blank.district, undefined);
    assert.equal(blank.village, undefined);

    const filled = parsed(createStudentSchema, {
      ...form,
      district: " Gasabo ",
      sector: "Kacyiru",
      cell: "Kamatamu",
      village: "Amahoro",
    });
    assert.deepEqual(
      [filled.district, filled.sector, filled.cell, filled.village],
      ["Gasabo", "Kacyiru", "Kamatamu", "Amahoro"],
    );
  });

  // 2026-12-10: Parent 1's name stopped being required (it was until then).
  test("Parent 1 may be left blank, and is still capped when given", () => {
    assert.equal(parsed(createStudentSchema, { ...form, parent1Name: " " }).parent1Name, undefined);
    assert.equal(errorsFor(createStudentSchema, { ...form, parent1Name: "x".repeat(121) }, "parent1Name").length, 1);
  });

  // 2026-10-26: what the import may leave out, the form may too.
  test("the form, like the import, needs only the name", () => {
    const data = parsed(createStudentSchema, {
      ...form,
      gender: "",
      dateOfBirth: "",
      admissionDate: "",
      parent1Name: "",
      parent1Phone: "",
    });
    assert.equal(data.gender, undefined);
    assert.equal(data.dateOfBirth, undefined);
    assert.equal(data.admissionDate, undefined);
    assert.equal(data.parent1Name, undefined);
    assert.equal(data.parent1Phone, undefined);
    assert.equal(importStudentSchema, createStudentSchema);
  });

  test("a date, when given, must be valid", () => {
    assert.deepEqual(errorsFor(createStudentSchema, { ...form, dateOfBirth: "31/01/2014" }, "dateOfBirth"), [
      "Enter a valid date.",
    ]);
    assert.deepEqual(errorsFor(createStudentSchema, { ...form, admissionDate: "soon" }, "admissionDate"), [
      "Enter a valid date.",
    ]);
  });

  test("the import needs only the name and Parent 1", () => {
    const data = parsed(importStudentSchema, {
      name: "Uwase Aline",
      admissionDate: "2026-09-01",
      parent1Name: "Uwase Marie",
      parent1Phone: "0788123456",
    });
    assert.equal(data.gender, undefined);
    assert.equal(data.dateOfBirth, undefined);

    const blank = parsed(importStudentSchema, { ...form, gender: "", dateOfBirth: "" });
    assert.equal(blank.gender, undefined);
    assert.equal(blank.dateOfBirth, undefined);
  });

  test("the import keeps a wrongly written Parent 1 phone as written", () => {
    assert.equal(parsed(importStudentSchema, { ...form, parent1Phone: "0252123456" }).parent1Phone, "0252123456");
    assert.equal(parsed(importStudentSchema, { ...form, parent1Phone: "078812" }).parent1Phone, "078812");
    assert.equal(parsed(importStudentSchema, { ...form, parent1Phone: "+250 788 123 456" }).parent1Phone, "+250 788 123 456");
  });

  test("the import accepts a blank Parent 1 phone", () => {
    assert.equal(parsed(importStudentSchema, { ...form, parent1Phone: "  " }).parent1Phone, undefined);
    assert.equal(parsed(importStudentSchema, { ...form, parent1Phone: "" }).parent1Phone, undefined);
  });

  test("the removed guardian fields are not accepted", () => {
    const data = parsed(createStudentSchema, {
      ...form,
      guardianEmail: "a@b.rw",
      guardianRelationship: "Mother",
    }) as Record<string, unknown>;
    assert.equal("guardianEmail" in data, false);
    assert.equal("guardianRelationship" in data, false);
  });

  test("status defaults to active when not given", () => {
    assert.equal(parsed(createStudentSchema, form).status, "ACTIVE");
    assert.equal(parsed(createStudentSchema, { ...form, status: "GRADUATED" }).status, "GRADUATED");
  });

  test("blank required fields get the form's own messages", () => {
    assert.deepEqual(errorsFor(createStudentSchema, { ...form, name: "  " }, "name"), [
      "Enter a name.",
    ]);
    assert.deepEqual(errorsFor(createStudentSchema, { ...form, gender: "Other" }, "gender"), [
      "Choose a gender.",
    ]);
  });

  test("an email, when given, must be valid", () => {
    assert.deepEqual(errorsFor(createStudentSchema, { ...form, email: "not-an-email" }, "email"), [
      "Enter a valid email address.",
    ]);
    assert.equal(
      parsed(createStudentSchema, { ...form, email: " aline@example.rw " }).email,
      "aline@example.rw",
    );
  });

  // Student numbers are generated on the server, never typed or imported.
  test("drops a client-supplied student number or school", () => {
    const data = parsed(createStudentSchema, { ...form, studentNumber: "KHA20269999", schoolId: "x" });

    assert.ok(!("studentNumber" in data));
    assert.ok(!("schoolId" in data));
  });

  test("editing needs the student, and still cannot change the number", () => {
    assert.equal(updateStudentSchema.safeParse(form).success, false);

    const data = parsed(updateStudentSchema, { ...form, studentId: "student-1", studentNumber: "KHA20269999" });

    assert.equal(data.studentId, "student-1");
    assert.ok(!("studentNumber" in data));
  });
});

describe("createClassSchema", () => {
  const form = { name: "Senior 6 A", level: "Senior 6", academicYearId: "year-1", capacity: "40" };

  test("coerces the capacity from the form", () => {
    assert.equal(parsed(createClassSchema, form).capacity, 40);
  });

  test("capacity is a whole number from 1 to 300", () => {
    const field = "capacity";

    assert.deepEqual(errorsFor(createClassSchema, { ...form, [field]: "0" }, field), [
      "Capacity must be at least 1.",
    ]);
    assert.deepEqual(errorsFor(createClassSchema, { ...form, [field]: "301" }, field), [
      "Capacity looks too high.",
    ]);
    assert.deepEqual(errorsFor(createClassSchema, { ...form, [field]: "40.5" }, field), [
      "Capacity must be a whole number.",
    ]);
  });
});

describe("searchStudentsSchema", () => {
  // One keystroke must not fan out into a scan of every student.
  test("needs at least two characters after trimming", () => {
    assert.equal(searchStudentsSchema.safeParse({ query: " a " }).success, false);
    assert.equal(parsed(searchStudentsSchema, { query: " al " }).query, "al");
  });

  test("refuses a pasted paragraph", () => {
    assert.equal(searchStudentsSchema.safeParse({ query: "a".repeat(81) }).success, false);
  });
});

describe("schoolClassificationSchema", () => {
  test("needs the school, and a section for General Education", () => {
    assert.ok(errorsFor(schoolClassificationSchema, { category: "TVET" }, "schoolId").length > 0);
    assert.deepEqual(
      errorsFor(schoolClassificationSchema, { schoolId: "s", category: "GENERAL_EDUCATION" }, "hasPrimary"),
      ["Choose at least one of Nursery, Primary and Secondary."],
    );
  });

  test("accepts TVET on its own", () => {
    assert.equal(parsed(schoolClassificationSchema, { schoolId: "s", category: "TVET" }).category, "TVET");
  });
});

describe("schoolProfileSchema (Settings, 2026-11-09)", () => {
  const form = { name: "  Nyamirambo  Primary ", location: "Kigali", phone: "", email: "", postalAddress: "" };

  test("blank contact details are none (null, so saving clears them)", () => {
    const data = parsed(schoolProfileSchema, form);
    assert.equal(data.name, "Nyamirambo  Primary");
    assert.equal(data.phone, null);
    assert.equal(data.email, null);
    assert.equal(data.postalAddress, null);
  });

  test("missing contact keys are none too", () => {
    const data = parsed(schoolProfileSchema, { name: "Nyamirambo Primary", location: "Kigali" });
    assert.equal(data.phone, null);
  });

  test("keeps a landline or mobile as written, and lower-cases the email", () => {
    const data = parsed(schoolProfileSchema, {
      ...form,
      phone: " +250 252 123 456 ",
      email: "Info@School.RW",
      postalAddress: "P.O. Box   123   Kigali",
    });
    assert.equal(data.phone, "+250 252 123 456");
    assert.equal(data.email, "info@school.rw");
    assert.equal(data.postalAddress, "P.O. Box 123 Kigali");
  });

  test("refuses a name or location too short, a phone that is not a number, a bad email", () => {
    assert.deepEqual(errorsFor(schoolProfileSchema, { ...form, name: " " }, "name"), ["Enter the school's name."]);
    assert.deepEqual(errorsFor(schoolProfileSchema, { ...form, location: "" }, "location"), [
      "Enter the school's location.",
    ]);
    assert.deepEqual(errorsFor(schoolProfileSchema, { ...form, phone: "call us" }, "phone"), [
      "Enter a phone number, such as 0788 123 456.",
    ]);
    assert.deepEqual(errorsFor(schoolProfileSchema, { ...form, email: "info@" }, "email"), [
      "Enter a valid email address.",
    ]);
  });

  test("keeps within the database's limits", () => {
    assert.ok(errorsFor(schoolProfileSchema, { ...form, phone: "0".repeat(31) }, "phone").length > 0);
    assert.ok(errorsFor(schoolProfileSchema, { ...form, postalAddress: "x".repeat(81) }, "postalAddress").length > 0);
  });
});

describe("termDatesSchema", () => {
  test("two real dates, start no later than end, as UTC midnight", () => {
    const data = parsed(termDatesSchema, { startDate: "2027-01-05", endDate: "2027-04-02" });
    assert.equal(data.startDate.toISOString(), "2027-01-05T00:00:00.000Z");
    assert.equal(data.endDate.toISOString(), "2027-04-02T00:00:00.000Z");
  });

  test("refuses a date that does not exist, a blank, and an end before the start", () => {
    assert.deepEqual(errorsFor(termDatesSchema, { startDate: "2027-02-31", endDate: "2027-04-02" }, "startDate"), [
      "That date does not exist.",
    ]);
    assert.ok(errorsFor(termDatesSchema, { startDate: "", endDate: "2027-04-02" }, "startDate").length > 0);
    assert.deepEqual(errorsFor(termDatesSchema, { startDate: "2027-04-02", endDate: "2027-01-05" }, "endDate"), [
      "The end must be on or after the start.",
    ]);
  });
});
