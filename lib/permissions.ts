// Relative rather than the "@/" alias so this pure-logic module can also be
// imported by the unit tests and the verification script, which run under
// plain node without the bundler's path mapping.
import type { Prisma } from "./generated/prisma/client.ts";

/**
 * Where a student's permission to leave stands, derived rather than stored.
 *
 * Nothing records "out" or "overdue": both follow from the permission's times
 * and the clock, so a student becomes overdue the moment `returnsBy` passes
 * without anyone having to update a status. Only the return itself is
 * written, because only a person can confirm it.
 */

export const PERMISSION_STATUSES = [
  "upcoming",
  "out",
  "overdue",
  "returned",
] as const;

export type PermissionStatus = (typeof PERMISSION_STATUSES)[number];

/** The words for each status, shared by the badge and the downloads. */
export const PERMISSION_STATUS_LABELS: Record<PermissionStatus, string> = {
  upcoming: "Not left yet",
  out: "Out",
  overdue: "Overdue",
  returned: "Returned",
};

export type PermissionTimes = {
  departsAt: Date;
  returnsBy: Date;
  returnedAt: Date | null;
};

export function permissionStatus(
  permission: PermissionTimes,
  now: Date = new Date(),
): PermissionStatus {
  if (permission.returnedAt) {
    return "returned";
  }

  if (now < permission.departsAt) {
    return "upcoming";
  }

  return now > permission.returnsBy ? "overdue" : "out";
}

/** Came back, but after the time they were due. */
export function returnedLate(permission: PermissionTimes) {
  return (
    permission.returnedAt !== null &&
    permission.returnedAt > permission.returnsBy
  );
}

/**
 * The same four states as a database filter, so a filtered list and the
 * badge on each of its rows can never disagree. Boundaries match
 * `permissionStatus` exactly: at `departsAt` a student is out, and at
 * `returnsBy` they are still on time.
 */
export function permissionStatusWhere(
  status: PermissionStatus,
  now: Date = new Date(),
): Prisma.StudentPermissionWhereInput {
  switch (status) {
    case "returned":
      return { returnedAt: { not: null } };
    case "upcoming":
      return { returnedAt: null, departsAt: { gt: now } };
    case "out":
      return {
        returnedAt: null,
        departsAt: { lte: now },
        returnsBy: { gte: now },
      };
    case "overdue":
      return { returnedAt: null, returnsBy: { lt: now } };
  }
}

/**
 * Whether Parent 1 may be texted about a permission after it was granted,
 * given the status of the latest text about it (null when there is none).
 *
 * Only when nobody has reached them yet: never texted, or the last text
 * failed. A text that is pending, sent or delivered stands, so the same
 * parent is not texted twice by accident. The permission's own status does
 * not matter — a parent may be told even after the student is back.
 */
export function canTextParentLater(latestNoticeStatus: string | null) {
  return latestNoticeStatus === null || latestNoticeStatus === "FAILED";
}

/** The printable slip for one permission (a PDF Route Handler). */
export function permissionSlipHref(schoolId: string, permissionId: string) {
  return `/schools/${schoolId}/permissions/${permissionId}/slip`;
}

// ---------------------------------------------------------------------------
// Kigali wall-clock time
// ---------------------------------------------------------------------------

/**
 * Kigali is UTC+2 all year round, with no daylight saving, so a fixed offset
 * is exact. The form's `datetime-local` value carries no zone at all; the
 * school means its own clock, whatever zone the server or browser is in.
 */
const KIGALI_OFFSET = "+02:00";
const KIGALI_OFFSET_MS = 2 * 60 * 60 * 1000;

const DATE_TIME_LOCAL = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2})?$/;

export function isDateTimeLocal(value: string) {
  return DATE_TIME_LOCAL.test(value);
}

/** "2026-10-02T14:00" read as Kigali time, or null when it is not one. */
export function fromKigaliDateTime(value: string): Date | null {
  const match = DATE_TIME_LOCAL.exec(value);

  if (!match) {
    return null;
  }

  const date = new Date(`${match[1]}T${match[2]}:00${KIGALI_OFFSET}`);

  // Rejects shapes that parse but are not real times, e.g. 2026-02-30.
  return Number.isNaN(date.getTime()) ||
    toKigaliDateTimeInput(date) !== `${match[1]}T${match[2]}`
    ? null
    : date;
}

/** A moment as the "YYYY-MM-DDTHH:mm" a `datetime-local` input expects. */
export function toKigaliDateTimeInput(value: Date) {
  return new Date(value.getTime() + KIGALI_OFFSET_MS)
    .toISOString()
    .slice(0, 16);
}

/** Midnight at the start of `value`'s day in Kigali, as an instant. */
export function startOfKigaliDay(value: Date = new Date()) {
  const day = toKigaliDateTimeInput(value).slice(0, 10);

  return new Date(`${day}T00:00:00${KIGALI_OFFSET}`);
}

/**
 * The grant dialog's "Back by" shortcuts (permissions.md), worked out from
 * when the student leaves, as "YYYY-MM-DDTHH:mm" Kigali wall-clock values:
 * +1 hour, +3 hours, 17:00 that day, and 08:00 the next day. They only fill
 * the field; the action checks the result as it checks anything typed. A
 * suggestion already past the departure (17:00 for a 18:00 departure) is left
 * out. Null when the departure is not a complete time yet.
 */
export function backBySuggestions(
  leaves: string,
): { label: string; value: string }[] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(leaves);

  if (!match) return null;

  const [, year, month, day, hour, minute] = match.map(Number);
  // Wall-clock arithmetic in UTC, so no time zone can shift it.
  const base = Date.UTC(year, month - 1, day, hour, minute);

  if (Number.isNaN(base)) return null;

  const wall = (ms: number) => new Date(ms).toISOString().slice(0, 16);
  const HOUR = 60 * 60 * 1000;
  const dayStart = Date.UTC(year, month - 1, day);

  return [
    { label: "+1 hour", value: wall(base + HOUR) },
    { label: "+3 hours", value: wall(base + 3 * HOUR) },
    { label: "End of day (17:00)", value: wall(dayStart + 17 * HOUR) },
    { label: "Tomorrow 08:00", value: wall(dayStart + 32 * HOUR) },
  ].filter((suggestion) => suggestion.value > leaves);
}
