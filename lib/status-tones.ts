/**
 * Which tone each status is drawn in, in one place (design-system/MASTER.md
 * §6.4). The words never come from here: they stay in each feature's label map
 * (STUDENT_STATUS_LABELS, SMS_STATUS_LABELS, PERMISSION_STATUS_LABELS, …), so a
 * badge's text is exactly what users already know.
 *
 *   success  done, present, good standing
 *   warning  needs attention soon, waiting, incomplete
 *   danger   overdue, failed, refused, full, stopped
 *   info     in progress, out, informational
 *   neutral  finished or set aside, nothing to do
 */

import {
  LeaveStatus,
  SmsCreditRequestStatus,
  SmsStatus,
  StaffAttendanceStatus,
  StaffStatus,
  StudentStatus,
} from "@/lib/generated/prisma/enums";
import type { InvoiceStatus } from "@/lib/invoices";
import type { PermissionStatus } from "@/lib/permissions";

export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

export const STUDENT_STATUS_TONE: Record<StudentStatus, StatusTone> = {
  [StudentStatus.ACTIVE]: "success",
  [StudentStatus.INACTIVE]: "danger",
  [StudentStatus.GRADUATED]: "neutral",
  [StudentStatus.TRANSFERRED]: "neutral",
  [StudentStatus.EXPELLED]: "danger",
};

/** A registered student with no class this year: "Not enrolled". */
export const NOT_ENROLLED_TONE: StatusTone = "warning";

export const STAFF_STATUS_TONE: Record<StaffStatus, StatusTone> = {
  [StaffStatus.ACTIVE]: "success",
  [StaffStatus.ON_LEAVE]: "warning",
  [StaffStatus.SUSPENDED]: "danger",
  [StaffStatus.RESIGNED]: "neutral",
  [StaffStatus.RETIRED]: "neutral",
};

export const STAFF_ATTENDANCE_TONE: Record<StaffAttendanceStatus, StatusTone> = {
  [StaffAttendanceStatus.PRESENT]: "success",
  [StaffAttendanceStatus.LATE]: "warning",
  [StaffAttendanceStatus.ABSENT]: "danger",
  [StaffAttendanceStatus.EXCUSED]: "info",
  [StaffAttendanceStatus.ON_LEAVE]: "warning",
};

export const LEAVE_STATUS_TONE: Record<LeaveStatus, StatusTone> = {
  [LeaveStatus.PENDING]: "warning",
  [LeaveStatus.APPROVED]: "success",
  [LeaveStatus.REJECTED]: "danger",
  [LeaveStatus.CANCELLED]: "neutral",
};

export const PERMISSION_STATUS_TONE: Record<PermissionStatus, StatusTone> = {
  upcoming: "warning",
  out: "info",
  overdue: "danger",
  returned: "success",
};

/**
 * "Accepted" (SENT) means the provider took the message, not that it arrived,
 * so it waits in warning; "Sending" (PENDING) is simply under way.
 */
export const SMS_STATUS_TONE: Record<SmsStatus, StatusTone> = {
  [SmsStatus.DELIVERED]: "success",
  [SmsStatus.SENT]: "warning",
  [SmsStatus.PENDING]: "info",
  [SmsStatus.FAILED]: "danger",
};

export const CREDIT_REQUEST_TONE: Record<SmsCreditRequestStatus, StatusTone> = {
  [SmsCreditRequestStatus.PENDING]: "warning",
  [SmsCreditRequestStatus.APPROVED]: "success",
  [SmsCreditRequestStatus.REJECTED]: "danger",
};

/** How far a subject's marking has got this term (Studies, class marks). */
export const MARKING_PROGRESS_TONE = {
  "not-started": "neutral",
  gap: "warning",
  complete: "success",
  "in-progress": "info",
} as const satisfies Record<string, StatusTone>;

/** An invoice to a school (System Finances): derived in lib/invoices.ts. */
export const INVOICE_STATUS_TONE = {
  UNPAID: "warning",
  OVERDUE: "danger",
  PAID: "success",
} as const satisfies Record<InvoiceStatus, StatusTone>;
