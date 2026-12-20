// Relative rather than the "@/" alias so this pure module can also be
// imported by the unit tests and the verification scripts, which run under
// plain node without the bundler's path mapping.
import { SmsCreditRequestStatus, SmsStatus } from "../generated/prisma/enums.ts";

/**
 * The words for an SMS's and a credit request's status, shared by the badges
 * on screen and the Excel/PDF downloads. They live here, not in the badge
 * components, so the server-side downloads do not depend on UI files.
 */

/**
 * SENT reads "Accepted", not "Sent": the provider has only queued it, and a
 * school reading "Sent" would take it to mean the parent has it.
 */
export const SMS_STATUS_LABELS: Record<SmsStatus, string> = {
  [SmsStatus.DELIVERED]: "Delivered",
  [SmsStatus.SENT]: "Accepted",
  [SmsStatus.PENDING]: "Sending",
  [SmsStatus.FAILED]: "Failed",
};

const CREDIT_REQUEST_STATUS_LABELS: Record<SmsCreditRequestStatus, string> = {
  [SmsCreditRequestStatus.PENDING]: "Awaiting approval",
  [SmsCreditRequestStatus.APPROVED]: "Approved",
  [SmsCreditRequestStatus.REJECTED]: "Rejected",
};

/**
 * An allocation is always APPROVED; it gets its own label so nobody reads it
 * as a request — "Reduced" when the monitor took SMS back (a negative amount).
 * Shared with the Messaging download.
 */
export function creditRequestStatusLabel(
  status: SmsCreditRequestStatus,
  isAllocation: boolean,
  approvedQuantity: number | null,
) {
  if (isAllocation) {
    return approvedQuantity !== null && approvedQuantity < 0 ? "Reduced" : "Allocated";
  }

  return CREDIT_REQUEST_STATUS_LABELS[status];
}
