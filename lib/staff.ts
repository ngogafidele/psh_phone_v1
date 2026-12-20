// Relative rather than the "@/" alias so this pure-logic module can also be
// imported by the verification script, which runs under plain node without the
// bundler's path mapping.
import {
  SchoolRole,
  StaffPosition,
  StaffStatus,
  SystemRole,
} from "./generated/prisma/enums.ts";

/**
 * Whether this user sees every staff profile in the school, or only their own.
 *
 * Administrators (and System Monitors) see all. Of ordinary staff, only a head
 * teacher still in post does — identified by the position on the staff record
 * their login is linked to. Someone who has resigned, retired or been
 * suspended keeps no wider view, even if their login still works.
 */
export function seesAllStaff(
  role: SchoolRole | "SYSTEM_MONITOR",
  own: { position: StaffPosition; status: StaffStatus } | null,
) {
  if (role !== SchoolRole.STAFF) {
    return true;
  }

  return (
    own !== null &&
    own.position === StaffPosition.HEAD_TEACHER &&
    (own.status === StaffStatus.ACTIVE || own.status === StaffStatus.ON_LEAVE)
  );
}

/**
 * Whether this user manages Studies: the school's subjects, every subject's
 * marks, remarks, report cards, every Studies download and the timetables.
 *
 * Administrators and System Monitors do. Of ordinary staff, the Director of
 * Studies (asked for 2026-10-25), and anyone an administrator or monitor has
 * made a Studies manager (`studiesManager`, asked for 2026-12-16), while
 * still in post — the same test as the head teacher's in `seesAllStaff`.
 */
export function managesStudies(
  role: SchoolRole | "SYSTEM_MONITOR",
  own: { position: StaffPosition; status: StaffStatus; studiesManager?: boolean } | null,
) {
  if (role !== SchoolRole.STAFF) {
    return true;
  }

  return (
    own !== null &&
    (own.position === StaffPosition.DOS || own.studiesManager === true) &&
    (own.status === StaffStatus.ACTIVE || own.status === StaffStatus.ON_LEAVE)
  );
}

/**
 * Whether this user may add, edit and switch off the school's violations
 * (not the red line or the decisions, which stay with administrators).
 *
 * Administrators and System Monitors may. Of ordinary staff, a Matron or a
 * Patron still in post (asked for 2026-12-10), the same test as the DOS's
 * in `managesStudies`, and a Discipline manager (`managesDiscipline`).
 */
export function managesViolations(
  role: SchoolRole | "SYSTEM_MONITOR",
  own: {
    position: StaffPosition;
    status: StaffStatus;
    disciplineManager?: boolean;
  } | null,
) {
  if (managesDiscipline(role, own)) {
    return true;
  }

  return (
    own !== null &&
    (own.position === StaffPosition.MATRON || own.position === StaffPosition.PATRON) &&
    (own.status === StaffStatus.ACTIVE || own.status === StaffStatus.ON_LEAVE)
  );
}

/**
 * Whether this user manages Discipline as an administrator does: the
 * violations list, the red line, decisions (expelling included), a violation
 * for a whole class, editing and deleting any record, and the parent's text
 * before it goes. Not the current term, which is the school's calendar.
 *
 * Administrators and System Monitors do. Of ordinary staff, anyone an
 * administrator or monitor has made a Discipline manager
 * (`disciplineManager`, asked for 2026-12-16), while still in post, as in
 * `managesStudies`. A Matron or Patron is not one by position: they manage
 * only the violations list (`managesViolations`) unless made one.
 */
export function managesDiscipline(
  role: SchoolRole | "SYSTEM_MONITOR",
  own: { status: StaffStatus; disciplineManager?: boolean } | null,
) {
  if (role !== SchoolRole.STAFF) {
    return true;
  }

  return (
    own !== null &&
    own.disciplineManager === true &&
    (own.status === StaffStatus.ACTIVE || own.status === StaffStatus.ON_LEAVE)
  );
}

/**
 * Whether a staff member can be chosen as a subject's teacher on its level:
 * a teaching position, and still in post (decided 2026-10-25).
 */
export function canTeachSubjects(member: { position: StaffPosition; status: StaffStatus }) {
  return (
    TEACHING_POSITIONS.includes(member.position) &&
    (member.status === StaffStatus.ACTIVE || member.status === StaffStatus.ON_LEAVE)
  );
}

/**
 * Whether a school administrator may reset this login's password.
 *
 * Only when this school wholly owns the account: an ordinary user whose every
 * membership is STAFF in this school. One that also opens another school, or
 * is an administrator here, would let one administrator take over an account
 * that reaches beyond their own staff. Inactive memberships count too — a
 * dormant one elsewhere can be reactivated.
 */
export function canResetStaffLogin(
  account: {
    systemRole: SystemRole;
    memberships: readonly { schoolId: string; role: SchoolRole }[];
  },
  schoolId: string,
) {
  return (
    account.systemRole === SystemRole.USER &&
    account.memberships.length > 0 &&
    account.memberships.every(
      (membership) =>
        membership.schoolId === schoolId && membership.role === SchoolRole.STAFF,
    )
  );
}

/**
 * Whether editing a staff member's details may also change their login's
 * name, email and phone. The same rule as resetting its password: a monitor
 * may change any login but another monitor's; an administrator only a login
 * this school wholly owns, so no school can change how an account that opens
 * another school signs in.
 */
export function mayChangeStaffLogin(
  role: SchoolRole | "SYSTEM_MONITOR",
  account: {
    systemRole: SystemRole;
    memberships: readonly { schoolId: string; role: SchoolRole }[];
  },
  schoolId: string,
) {
  return role === "SYSTEM_MONITOR"
    ? account.systemRole === SystemRole.USER
    : canResetStaffLogin(account, schoolId);
}

/**
 * Which posts count as teaching.
 *
 * Kept here rather than inferred from whether someone currently holds a class
 * assignment: a teacher between assignments is still a teacher, and the
 * directory's "Teaching" figure should not drop when a timetable is being
 * rebuilt.
 */
export const TEACHING_POSITIONS: readonly StaffPosition[] = [
  StaffPosition.HEAD_TEACHER,
  StaffPosition.DEPUTY_HEAD,
  StaffPosition.DOS,
  StaffPosition.TEACHER,
];

export function isTeachingPosition(position: StaffPosition) {
  return TEACHING_POSITIONS.includes(position);
}

/** Positions that do not teach — the complement, so the two always sum. */
export const NON_TEACHING_POSITIONS: readonly StaffPosition[] = Object.values(
  StaffPosition,
).filter((position) => !TEACHING_POSITIONS.includes(position));

/** Still working at the school: Active, or away on leave. */
export function isInPost(status: StaffStatus) {
  return status === StaffStatus.ACTIVE || status === StaffStatus.ON_LEAVE;
}

/** Has left the school for good, as opposed to a suspension. */
export function hasLeft(status: StaffStatus) {
  return status === StaffStatus.RESIGNED || status === StaffStatus.RETIRED;
}

export type StaffStanding = { status: StaffStatus; position: StaffPosition };

/**
 * What editing a staff member's details does beyond saving them (decided
 * 2026-12-11), worked out from their status and position before and after.
 *
 * - Leaving (Resigned, Retired) needs an end date, ends their teaching, and
 *   ends their login's access to the school, revoking an unused account link.
 * - Suspended ends the login's access only; posts and lessons stay.
 * - Moving from a teaching to a non-teaching position ends their teaching.
 * - Coming back in post gives the login access again, never the posts.
 *
 * "Ends their teaching" is the posts, the subjects they teach on a level and
 * the lessons they are timetabled for; the actions are safe to repeat.
 */
export function staffEditEffects(before: StaffStanding, after: StaffStanding) {
  return {
    needsEndDate: hasLeft(after.status),
    endsTeaching:
      hasLeft(after.status) ||
      (isTeachingPosition(before.position) && !isTeachingPosition(after.position)),
    endsAccess: isInPost(before.status) && !isInPost(after.status),
    restoresAccess: !isInPost(before.status) && isInPost(after.status),
    revokesLinks: hasLeft(after.status) && !hasLeft(before.status),
  };
}

/**
 * Working days (Mon–Fri) covered by a leave request, inclusive of both ends.
 *
 * Derived rather than stored: a saved count is wrong the moment the school
 * calendar changes, the same reasoning behind deriving discipline points from
 * their records. Public holidays are not modelled yet, so this counts weekdays.
 */
export function workingDaysBetween(start: Date, end: Date) {
  if (end < start) {
    return 0;
  }

  let days = 0;
  const cursor = new Date(start);
  cursor.setUTCHours(0, 0, 0, 0);

  const last = new Date(end);
  last.setUTCHours(0, 0, 0, 0);

  while (cursor <= last) {
    const weekday = cursor.getUTCDay();

    if (weekday !== 0 && weekday !== 6) {
      days += 1;
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return days;
}
