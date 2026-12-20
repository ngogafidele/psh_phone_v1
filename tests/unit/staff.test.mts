import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  SchoolRole,
  StaffPosition,
  StaffStatus,
  SystemRole,
} from "../../lib/generated/prisma/enums.ts";
import {
  NON_TEACHING_POSITIONS,
  TEACHING_POSITIONS,
  canResetStaffLogin,
  canTeachSubjects,
  hasLeft,
  isInPost,
  isTeachingPosition,
  mayChangeStaffLogin,
  staffEditEffects,
  managesStudies,
  managesViolations,
  seesAllStaff,
  workingDaysBetween,
} from "../../lib/staff.ts";

const utc = (year: number, month: number, day: number, hour = 0) =>
  new Date(Date.UTC(year, month - 1, day, hour));

describe("teaching positions", () => {
  test("head, deputy and teacher teach; the bursar does not", () => {
    assert.equal(isTeachingPosition(StaffPosition.HEAD_TEACHER), true);
    assert.equal(isTeachingPosition(StaffPosition.DEPUTY_HEAD), true);
    assert.equal(isTeachingPosition(StaffPosition.TEACHER), true);
    assert.equal(isTeachingPosition(StaffPosition.BURSAR), false);
    // Added 2026-10-21: the Director of Studies teaches; boarding staff do not.
    assert.equal(isTeachingPosition(StaffPosition.DOS), true);
    assert.equal(isTeachingPosition(StaffPosition.MATRON), false);
    assert.equal(isTeachingPosition(StaffPosition.PATRON), false);
  });

  // The directory's Teaching and Non-teaching figures must always sum.
  test("teaching and non-teaching partition every position", () => {
    const all = Object.values(StaffPosition);

    assert.equal(TEACHING_POSITIONS.length + NON_TEACHING_POSITIONS.length, all.length);
    assert.ok(NON_TEACHING_POSITIONS.every((p) => !TEACHING_POSITIONS.includes(p)));
  });
});

describe("seesAllStaff", () => {
  const head = { position: StaffPosition.HEAD_TEACHER, status: StaffStatus.ACTIVE };

  test("administrators and monitors see everyone, with or without a profile", () => {
    assert.equal(seesAllStaff(SchoolRole.SCHOOL_ADMIN, null), true);
    assert.equal(seesAllStaff("SYSTEM_MONITOR", null), true);
  });

  test("a head teacher in post sees everyone, on leave included", () => {
    assert.equal(seesAllStaff(SchoolRole.STAFF, head), true);
    assert.equal(seesAllStaff(SchoolRole.STAFF, { ...head, status: StaffStatus.ON_LEAVE }), true);
  });

  test("a head teacher who has left or is suspended does not", () => {
    for (const status of [StaffStatus.RESIGNED, StaffStatus.RETIRED, StaffStatus.SUSPENDED]) {
      assert.equal(seesAllStaff(SchoolRole.STAFF, { ...head, status }), false, status);
    }
  });

  test("other staff, the deputy included, and staff with no profile do not", () => {
    assert.equal(
      seesAllStaff(SchoolRole.STAFF, { ...head, position: StaffPosition.DEPUTY_HEAD }),
      false,
    );
    assert.equal(seesAllStaff(SchoolRole.STAFF, { ...head, position: StaffPosition.TEACHER }), false);
    assert.equal(seesAllStaff(SchoolRole.STAFF, null), false);
  });
});

describe("managesStudies", () => {
  const dos = { position: StaffPosition.DOS, status: StaffStatus.ACTIVE };

  test("administrators and monitors manage subjects, with or without a profile", () => {
    assert.equal(managesStudies(SchoolRole.SCHOOL_ADMIN, null), true);
    assert.equal(managesStudies("SYSTEM_MONITOR", null), true);
  });

  test("the Director of Studies in post does, on leave included", () => {
    assert.equal(managesStudies(SchoolRole.STAFF, dos), true);
    assert.equal(managesStudies(SchoolRole.STAFF, { ...dos, status: StaffStatus.ON_LEAVE }), true);
  });

  test("a DOS who has left or is suspended does not", () => {
    for (const status of [StaffStatus.RESIGNED, StaffStatus.RETIRED, StaffStatus.SUSPENDED]) {
      assert.equal(managesStudies(SchoolRole.STAFF, { ...dos, status }), false, status);
    }
  });

  test("other staff, the head teacher included, and staff with no profile do not", () => {
    for (const position of [StaffPosition.HEAD_TEACHER, StaffPosition.DEPUTY_HEAD, StaffPosition.TEACHER]) {
      assert.equal(managesStudies(SchoolRole.STAFF, { ...dos, position }), false, position);
    }
    assert.equal(managesStudies(SchoolRole.STAFF, null), false);
    assert.equal(managesStudies(SchoolRole.STAFF, { ...dos, position: StaffPosition.TEACHER, studiesManager: false }), false);
  });

  test("staff made a Studies manager do, whatever their position, while in post", () => {
    const manager = { position: StaffPosition.TEACHER, status: StaffStatus.ACTIVE, studiesManager: true };
    assert.equal(managesStudies(SchoolRole.STAFF, manager), true);
    assert.equal(managesStudies(SchoolRole.STAFF, { ...manager, status: StaffStatus.ON_LEAVE }), true);
    assert.equal(managesStudies(SchoolRole.STAFF, { ...manager, position: StaffPosition.BURSAR }), true);
    for (const status of [StaffStatus.RESIGNED, StaffStatus.RETIRED, StaffStatus.SUSPENDED]) {
      assert.equal(managesStudies(SchoolRole.STAFF, { ...manager, status }), false, status);
    }
  });
});

describe("managesViolations", () => {
  const matron = { position: StaffPosition.MATRON, status: StaffStatus.ACTIVE };

  test("administrators and monitors manage violations, with or without a profile", () => {
    assert.equal(managesViolations(SchoolRole.SCHOOL_ADMIN, null), true);
    assert.equal(managesViolations("SYSTEM_MONITOR", null), true);
  });

  test("a matron or patron in post does, on leave included", () => {
    assert.equal(managesViolations(SchoolRole.STAFF, matron), true);
    assert.equal(managesViolations(SchoolRole.STAFF, { ...matron, position: StaffPosition.PATRON }), true);
    assert.equal(managesViolations(SchoolRole.STAFF, { ...matron, status: StaffStatus.ON_LEAVE }), true);
  });

  test("one who has left or is suspended does not", () => {
    for (const status of [StaffStatus.RESIGNED, StaffStatus.RETIRED, StaffStatus.SUSPENDED]) {
      assert.equal(managesViolations(SchoolRole.STAFF, { ...matron, status }), false, status);
    }
  });

  test("other staff, the DOS and head teacher included, and staff with no profile do not", () => {
    for (const position of [StaffPosition.HEAD_TEACHER, StaffPosition.DOS, StaffPosition.TEACHER]) {
      assert.equal(managesViolations(SchoolRole.STAFF, { ...matron, position }), false, position);
    }
    assert.equal(managesViolations(SchoolRole.STAFF, null), false);
  });
});

describe("canTeachSubjects", () => {
  test("every teaching position in post can be chosen, on leave included", () => {
    for (const position of TEACHING_POSITIONS) {
      assert.equal(canTeachSubjects({ position, status: StaffStatus.ACTIVE }), true, position);
      assert.equal(canTeachSubjects({ position, status: StaffStatus.ON_LEAVE }), true, position);
    }
  });

  test("not a non-teaching position", () => {
    for (const position of NON_TEACHING_POSITIONS) {
      assert.equal(canTeachSubjects({ position, status: StaffStatus.ACTIVE }), false, position);
    }
  });

  test("not a teacher who is suspended, has resigned or retired", () => {
    for (const status of [StaffStatus.SUSPENDED, StaffStatus.RESIGNED, StaffStatus.RETIRED]) {
      assert.equal(canTeachSubjects({ position: StaffPosition.TEACHER, status }), false, status);
    }
  });
});

describe("canResetStaffLogin", () => {
  const staffHere = { schoolId: "school-a", role: SchoolRole.STAFF };

  test("a login that is staff only at this school can be reset", () => {
    assert.equal(
      canResetStaffLogin({ systemRole: SystemRole.USER, memberships: [staffHere] }, "school-a"),
      true,
    );
  });

  test("not if the login also opens another school", () => {
    assert.equal(
      canResetStaffLogin(
        {
          systemRole: SystemRole.USER,
          memberships: [staffHere, { schoolId: "school-b", role: SchoolRole.STAFF }],
        },
        "school-a",
      ),
      false,
    );
  });

  test("not if the login is an administrator here", () => {
    assert.equal(
      canResetStaffLogin(
        {
          systemRole: SystemRole.USER,
          memberships: [{ schoolId: "school-a", role: SchoolRole.SCHOOL_ADMIN }],
        },
        "school-a",
      ),
      false,
    );
  });

  test("never a System Monitor, and never a login with no membership here", () => {
    assert.equal(
      canResetStaffLogin({ systemRole: SystemRole.SYSTEM_MONITOR, memberships: [staffHere] }, "school-a"),
      false,
    );
    assert.equal(
      canResetStaffLogin({ systemRole: SystemRole.USER, memberships: [] }, "school-a"),
      false,
    );
  });
});

describe("workingDaysBetween", () => {
  // 28 September 2026 is a Monday.
  const monday = utc(2026, 9, 28);

  test("Monday to Sunday is five working days", () => {
    assert.equal(workingDaysBetween(monday, utc(2026, 10, 4)), 5);
  });

  test("counts both ends: a single weekday is one day", () => {
    assert.equal(workingDaysBetween(monday, monday), 1);
  });

  test("a weekend alone is no working days", () => {
    assert.equal(workingDaysBetween(utc(2026, 10, 3), utc(2026, 10, 4)), 0);
  });

  test("two full weeks is ten working days", () => {
    assert.equal(workingDaysBetween(monday, utc(2026, 10, 9)), 10);
  });

  test("an end before the start is zero, not negative", () => {
    assert.equal(workingDaysBetween(utc(2026, 10, 2), monday), 0);
  });

  test("the time of day is ignored", () => {
    assert.equal(workingDaysBetween(utc(2026, 9, 28, 23), utc(2026, 9, 29, 1)), 2);
  });

  test("does not modify the dates it was given", () => {
    const start = utc(2026, 9, 28, 15);
    const end = utc(2026, 10, 2, 15);

    workingDaysBetween(start, end);

    assert.deepEqual(start, utc(2026, 9, 28, 15));
    assert.deepEqual(end, utc(2026, 10, 2, 15));
  });
});

describe("staffEditEffects", () => {
  const teacher = (status: StaffStatus) => ({ status, position: StaffPosition.TEACHER });
  const bursar = (status: StaffStatus) => ({ status, position: StaffPosition.BURSAR });
  const none = {
    needsEndDate: false,
    endsTeaching: false,
    endsAccess: false,
    restoresAccess: false,
    revokesLinks: false,
  };

  test("in post means Active or On leave; left means Resigned or Retired", () => {
    assert.deepEqual(Object.values(StaffStatus).filter(isInPost), [StaffStatus.ACTIVE, StaffStatus.ON_LEAVE]);
    assert.deepEqual(Object.values(StaffStatus).filter(hasLeft), [StaffStatus.RESIGNED, StaffStatus.RETIRED]);
  });

  test("details alone, or going on leave, change nothing else", () => {
    assert.deepEqual(staffEditEffects(teacher(StaffStatus.ACTIVE), teacher(StaffStatus.ACTIVE)), none);
    assert.deepEqual(staffEditEffects(teacher(StaffStatus.ACTIVE), teacher(StaffStatus.ON_LEAVE)), none);
  });

  test("leaving ends teaching and access, revokes links, needs an end date", () => {
    for (const status of [StaffStatus.RESIGNED, StaffStatus.RETIRED]) {
      assert.deepEqual(staffEditEffects(teacher(StaffStatus.ACTIVE), teacher(status)), {
        needsEndDate: true,
        endsTeaching: true,
        endsAccess: true,
        restoresAccess: false,
        revokesLinks: true,
      });
    }
  });

  test("suspension ends access only", () => {
    assert.deepEqual(staffEditEffects(teacher(StaffStatus.ACTIVE), teacher(StaffStatus.SUSPENDED)), {
      ...none,
      endsAccess: true,
    });
  });

  test("leaving after a suspension does not end access twice, but does end teaching", () => {
    const effects = staffEditEffects(teacher(StaffStatus.SUSPENDED), teacher(StaffStatus.RESIGNED));

    assert.equal(effects.endsAccess, false);
    assert.equal(effects.endsTeaching, true);
    assert.equal(effects.revokesLinks, true);
  });

  test("coming back in post restores access, never teaching", () => {
    for (const before of [StaffStatus.SUSPENDED, StaffStatus.RESIGNED, StaffStatus.RETIRED]) {
      assert.deepEqual(staffEditEffects(teacher(before), teacher(StaffStatus.ACTIVE)), {
        ...none,
        restoresAccess: true,
      });
    }
  });

  test("giving up a teaching position ends teaching only; the reverse ends nothing", () => {
    assert.deepEqual(staffEditEffects(teacher(StaffStatus.ACTIVE), bursar(StaffStatus.ACTIVE)), {
      ...none,
      endsTeaching: true,
    });
    assert.deepEqual(staffEditEffects(bursar(StaffStatus.ACTIVE), teacher(StaffStatus.ACTIVE)), none);
    assert.equal(
      staffEditEffects(teacher(StaffStatus.ACTIVE), { status: StaffStatus.ACTIVE, position: StaffPosition.DOS })
        .endsTeaching,
      false,
      "Teacher to DOS stays teaching",
    );
  });
});

describe("mayChangeStaffLogin", () => {
  const staffHere = {
    systemRole: SystemRole.USER,
    memberships: [{ schoolId: "s1", role: SchoolRole.STAFF }],
  };

  test("an administrator changes only a login this school wholly owns as staff", () => {
    assert.equal(mayChangeStaffLogin(SchoolRole.SCHOOL_ADMIN, staffHere, "s1"), true);
    assert.equal(
      mayChangeStaffLogin(
        SchoolRole.SCHOOL_ADMIN,
        { ...staffHere, memberships: [...staffHere.memberships, { schoolId: "s2", role: SchoolRole.STAFF }] },
        "s1",
      ),
      false,
      "also opens another school",
    );
    assert.equal(
      mayChangeStaffLogin(
        SchoolRole.SCHOOL_ADMIN,
        { ...staffHere, memberships: [{ schoolId: "s1", role: SchoolRole.SCHOOL_ADMIN }] },
        "s1",
      ),
      false,
      "an administrator's login",
    );
  });

  test("a monitor changes any login but a monitor's", () => {
    assert.equal(
      mayChangeStaffLogin(
        "SYSTEM_MONITOR",
        { ...staffHere, memberships: [{ schoolId: "s2", role: SchoolRole.SCHOOL_ADMIN }] },
        "s1",
      ),
      true,
    );
    assert.equal(
      mayChangeStaffLogin("SYSTEM_MONITOR", { ...staffHere, systemRole: SystemRole.SYSTEM_MONITOR }, "s1"),
      false,
    );
  });
});
