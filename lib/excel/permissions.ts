import { SMS_STATUS_LABELS } from "@/lib/messaging/status-labels";
import { type TableSheet, toKigaliWallClock } from "@/lib/excel/workbook";
import { formatDateTime } from "@/lib/format";
import {
  PERMISSION_STATUS_LABELS,
  permissionStatus,
  type PermissionStatus,
  returnedLate,
} from "@/lib/permissions";
import { PERMISSIONS_EXPORT_LIMIT, type PermissionRow } from "@/lib/queries/permissions";

/**
 * The permissions log as the page lists it: newest first, the status filter
 * applied, each row's status worked out against one clock, as on screen.
 */
export function permissionsTable(
  permissions: PermissionRow[],
  options: {
    status: PermissionStatus | undefined;
    total: number;
    truncated: boolean;
    now: Date;
  },
): TableSheet<PermissionRow> {
  const status = (row: PermissionRow) => {
    const label = PERMISSION_STATUS_LABELS[permissionStatus(row, options.now)];

    return returnedLate(row) ? `${label} late` : label;
  };

  return {
    name: "Permissions",
    title: "Permissions",
    meta: [
      options.status ? `Showing: ${PERMISSION_STATUS_LABELS[options.status]}` : null,
      `${options.total} ${options.total === 1 ? "permission" : "permissions"} · as of ${formatDateTime(options.now)}. Times are Kigali time.`,
    ],
    columns: [
      { header: "Granted", width: 17, value: (p) => toKigaliWallClock(p.createdAt), format: "datetime" },
      { header: "Student ID", width: 15, value: (p) => p.student.studentNumber, format: "text" },
      { header: "Student", width: 24, value: (p) => p.student.name },
      { header: "Destination", width: 18, value: (p) => p.destination },
      { header: "Reason", width: 28, value: (p) => p.reason },
      { header: "Leaves", width: 17, value: (p) => toKigaliWallClock(p.departsAt), format: "datetime" },
      { header: "Back by", width: 17, value: (p) => toKigaliWallClock(p.returnsBy), format: "datetime" },
      { header: "Status", width: 14, value: status },
      { header: "Returned", width: 17, value: (p) => toKigaliWallClock(p.returnedAt), format: "datetime" },
      { header: "Granted by", width: 20, value: (p) => p.grantedBy },
      {
        header: "Parent SMS",
        width: 12,
        value: (p) => (p.guardianNotice ? SMS_STATUS_LABELS[p.guardianNotice.status] : null),
      },
    ],
    rows: permissions,
    footnote: options.truncated
      ? `Truncated: ${options.total} permissions match, and this file lists the first ${PERMISSIONS_EXPORT_LIMIT}.`
      : permissions.length === 0
        ? "No permissions to list."
        : null,
  };
}
