import {
  EmploymentType,
  Gender,
  LeaveStatus,
  LeaveType,
  ResidencyType,
  SchoolCategory,
  SchoolRole,
  SchoolSection,
  StaffAttendanceStatus,
  StaffAssignmentRole,
  StaffPosition,
  StaffStatus,
  StudentStatus,
  ViolationCategory,
} from "@/lib/generated/prisma/enums";
import { sectionsOf, type SchoolLevels } from "@/lib/academic-levels";
import type { Wording } from "@/lib/wording";

/**
 * Enum-to-label mapping lives here so the database keeps shouting in
 * SCREAMING_CASE while the interface reads like English, and so a wording
 * change happens in one place.
 */

export const SCHOOL_ROLE_LABELS: Record<SchoolRole, string> = {
  [SchoolRole.SCHOOL_ADMIN]: "School Administrator",
  [SchoolRole.STAFF]: "Staff",
};

export const SCHOOL_CATEGORY_LABELS: Record<SchoolCategory, string> = {
  [SchoolCategory.GENERAL_EDUCATION]: "General Education",
  [SchoolCategory.TVET]: "TVET",
};

/**
 * What a school teaches, in words: "Nursery, Primary & Secondary" for General
 * Education, "RTQF levels 3–5" for TVET.
 */
export function schoolLevelsLabel(school: SchoolLevels) {
  if (school.category === SchoolCategory.TVET) {
    return "RTQF levels 3–5";
  }

  const names = sectionsOf(school).map((section) => SECTION_LABELS[section]);

  return names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

/** "General Education · Primary & Secondary", "TVET · Levels 3–5". */
export function schoolClassificationLabel(school: SchoolLevels) {
  return `${SCHOOL_CATEGORY_LABELS[school.category]} · ${schoolLevelsLabel(school)}`;
}

export const RESIDENCY_LABELS: Record<ResidencyType, string> = {
  [ResidencyType.DAY]: "Day",
  [ResidencyType.BOARDING]: "Boarding",
  [ResidencyType.DAY_AND_BOARDING]: "Day & Boarding",
};

export const SECTION_LABELS: Record<SchoolSection, string> = {
  [SchoolSection.NURSERY]: "Nursery",
  [SchoolSection.PRIMARY]: "Primary",
  [SchoolSection.SECONDARY]: "Secondary",
};

export const GENDER_LABELS: Record<Gender, string> = {
  [Gender.MALE]: "Male",
  [Gender.FEMALE]: "Female",
};

export const STUDENT_STATUS_LABELS: Record<StudentStatus, string> = {
  [StudentStatus.ACTIVE]: "Active",
  [StudentStatus.INACTIVE]: "Inactive",
  [StudentStatus.GRADUATED]: "Graduated",
  [StudentStatus.TRANSFERRED]: "Transferred",
  [StudentStatus.EXPELLED]: "Expelled",
};

export const VIOLATION_CATEGORY_LABELS: Record<ViolationCategory, string> = {
  [ViolationCategory.ATTENDANCE]: "Attendance",
  [ViolationCategory.UNIFORM]: "Uniform",
  [ViolationCategory.ACADEMIC]: "Academic",
  [ViolationCategory.BEHAVIOR]: "Behaviour",
  [ViolationCategory.PROPERTY]: "Property",
  [ViolationCategory.OTHER]: "Other",
};

/** Up to two letters for a logo placeholder, e.g. "Kigali Heights" -> "KH". */
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter((word) => /[a-z]/i.test(word))
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");
}

/** Dates are stored at UTC midnight, so they must be read back in UTC. */
export function formatDate(value: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(value);
}

/**
 * A moment rather than a date — when an SMS went out. Shown in Kigali time,
 * not the server's zone, so it matches the clock on the wall of the school.
 */
export function formatDateTime(value: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Kigali",
  }).format(value);
}

/**
 * The Kigali calendar day of a moment. Not `formatDate`, which reads a
 * date-only value stored at UTC midnight and would show the previous day for
 * anything recorded between midnight and 02:00 in Kigali.
 */
export function formatKigaliDate(value: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Kigali",
  }).format(value);
}

const NUMERIC_KIGALI = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Africa/Kigali",
});

function kigaliParts(value: Date) {
  const parts = NUMERIC_KIGALI.formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? "";
  return { date: `${part("day")}/${part("month")}/${part("year")}`, time: `${part("hour")}:${part("minute")}` };
}

/** The Kigali day of a moment in numbers, day first: "16/12/2026" (report cards, 2026-12-16). */
export function formatNumericKigaliDate(value: Date) {
  return kigaliParts(value).date;
}

/** A moment in Kigali in numbers, day first, 24-hour: "16/12/2026 14:32". */
export function formatNumericKigaliDateTime(value: Date) {
  const { date, time } = kigaliParts(value);
  return `${date} ${time}`;
}

/** A time of day in Kigali, 24-hour: "14:32" (a save on the marks page). */
export function formatKigaliTime(value: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Africa/Kigali",
  }).format(value);
}

/**
 * Today in Kigali as "YYYY-MM-DD", the value a date input takes. Not
 * `toISOString()`, which is UTC and gives yesterday from 00:00 to 02:00 Kigali.
 */
export function kigaliIsoDate(now: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Kigali",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat("en-GB").format(value);
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

export const STAFF_POSITION_LABELS: Record<StaffPosition, string> = {
  [StaffPosition.HEAD_TEACHER]: "Head Teacher",
  [StaffPosition.DEPUTY_HEAD]: "Deputy Head",
  [StaffPosition.DOS]: "DOS",
  [StaffPosition.TEACHER]: "Teacher",
  [StaffPosition.ADMINISTRATOR]: "Administrator",
  [StaffPosition.BURSAR]: "Bursar",
  [StaffPosition.LIBRARIAN]: "Librarian",
  [StaffPosition.COUNSELLOR]: "Counsellor",
  [StaffPosition.MATRON]: "Matron",
  [StaffPosition.PATRON]: "Patron",
  [StaffPosition.SUPPORT]: "Support",
  [StaffPosition.OTHER]: "Other",
};

/**
 * The position labels a school uses: at a TVET school the head teacher is the
 * "School Manager" (2026-12-16). Pass the school's wording; without it, the
 * General Education labels.
 */
export function positionLabelsFor(wording?: Pick<Wording, "isTvet" | "HeadTeacher">): Record<StaffPosition, string> {
  return wording?.isTvet
    ? { ...STAFF_POSITION_LABELS, [StaffPosition.HEAD_TEACHER]: wording.HeadTeacher }
    : STAFF_POSITION_LABELS;
}

/**
 * A staff member's position as shown: the title typed in for Other (e.g.
 * "Driver"), otherwise the position's own label (2026-12-11), from the
 * school's labels (`positionLabelsFor`).
 */
export function staffPositionLabel(
  member: { position: StaffPosition; positionOther?: string | null },
  labels: Record<StaffPosition, string> = STAFF_POSITION_LABELS,
) {
  return member.position === StaffPosition.OTHER && member.positionOther
    ? member.positionOther
    : labels[member.position];
}

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  [EmploymentType.FULL_TIME]: "Full time",
  [EmploymentType.PART_TIME]: "Part time",
  [EmploymentType.CONTRACT]: "Contract",
  [EmploymentType.VOLUNTEER]: "Volunteer",
};

export const STAFF_STATUS_LABELS: Record<StaffStatus, string> = {
  [StaffStatus.ACTIVE]: "Active",
  [StaffStatus.ON_LEAVE]: "On leave",
  [StaffStatus.SUSPENDED]: "Suspended",
  [StaffStatus.RESIGNED]: "Resigned",
  [StaffStatus.RETIRED]: "Retired",
};

export const STAFF_ASSIGNMENT_ROLE_LABELS: Record<StaffAssignmentRole, string> = {
  [StaffAssignmentRole.CLASS_TEACHER]: "Class teacher",
  [StaffAssignmentRole.SUBJECT_TEACHER]: "Subject teacher",
  [StaffAssignmentRole.ASSISTANT]: "Assistant",
};

/** A post's role in the school's words: "Level teacher" and "Module teacher" for TVET. */
export function staffAssignmentRoleLabel(role: StaffAssignmentRole, wording: Wording) {
  if (role === StaffAssignmentRole.CLASS_TEACHER) {
    return wording.ClassTeacher;
  }

  if (role === StaffAssignmentRole.SUBJECT_TEACHER) {
    return `${wording.Subject} teacher`;
  }

  return STAFF_ASSIGNMENT_ROLE_LABELS[role];
}

export const STAFF_ATTENDANCE_STATUS_LABELS: Record<
  StaffAttendanceStatus,
  string
> = {
  [StaffAttendanceStatus.PRESENT]: "Present",
  [StaffAttendanceStatus.LATE]: "Late",
  [StaffAttendanceStatus.ABSENT]: "Absent",
  [StaffAttendanceStatus.EXCUSED]: "Excused",
  [StaffAttendanceStatus.ON_LEAVE]: "On leave",
};

export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  [LeaveType.ANNUAL]: "Annual",
  [LeaveType.SICK]: "Sick",
  [LeaveType.MATERNITY]: "Maternity",
  [LeaveType.PATERNITY]: "Paternity",
  [LeaveType.COMPASSIONATE]: "Compassionate",
  [LeaveType.STUDY]: "Study",
  [LeaveType.UNPAID]: "Unpaid",
  [LeaveType.OTHER]: "Other",
};

export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  [LeaveStatus.PENDING]: "Pending",
  [LeaveStatus.APPROVED]: "Approved",
  [LeaveStatus.REJECTED]: "Rejected",
  [LeaveStatus.CANCELLED]: "Cancelled",
};
