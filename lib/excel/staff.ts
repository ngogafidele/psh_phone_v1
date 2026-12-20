import type { TableSheet } from "@/lib/excel/workbook";
import {
  EMPLOYMENT_TYPE_LABELS,
  formatDateTime,
  GENDER_LABELS,
  STAFF_STATUS_LABELS,
  staffPositionLabel,
} from "@/lib/format";
import type { StaffMember } from "@/lib/generated/prisma/client";
import type { StaffPosition } from "@/lib/generated/prisma/enums";
import { STAFF_EXPORT_LIMIT } from "@/lib/queries/staff";

type StaffDirectoryOptions = {
  filterSummary: string | null;
  total: number;
  truncated: boolean;
  generatedAt: Date;
  /** The school's position labels (`positionLabelsFor`): a TVET school's head teacher is the School Manager. */
  positionLabels?: Record<StaffPosition, string>;
};

/**
 * The staff directory as a table, carrying the page's current filters. The
 * workbook and the PDF are both drawn from it, so they list the same thing.
 */
export function staffDirectoryTable(
  members: StaffMember[],
  options: StaffDirectoryOptions,
): TableSheet<StaffMember> {
  return {
    name: "Staff",
    title: "Staff Directory",
    meta: [
      options.filterSummary ? `Filtered: ${options.filterSummary}` : null,
      `${options.total} staff · generated ${formatDateTime(options.generatedAt)}`,
    ],
    columns: [
      { header: "Staff ID", width: 12, value: (m) => m.staffNumber, format: "text" },
      { header: "Name", width: 30, value: (m) => m.name },
      { header: "Gender", width: 9, value: (m) => GENDER_LABELS[m.gender] },
      { header: "Position", width: 16, value: (m) => staffPositionLabel(m, options.positionLabels) },
      { header: "Employment", width: 13, value: (m) => EMPLOYMENT_TYPE_LABELS[m.employmentType] },
      { header: "Status", width: 11, value: (m) => STAFF_STATUS_LABELS[m.status] },
      { header: "Department", width: 16, value: (m) => m.department },
      { header: "Qualification", width: 18, value: (m) => m.qualification },
      { header: "Phone", width: 15, value: (m) => m.phone, format: "text" },
      { header: "Email", width: 26, value: (m) => m.email },
      { header: "Hire date", width: 12, value: (m) => m.hireDate, format: "date" },
      { header: "End date", width: 12, value: (m) => m.endDate, format: "date" },
    ],
    rows: members,
    footnote: options.truncated
      ? `Truncated: ${options.total} staff match, and this file lists the first ${STAFF_EXPORT_LIMIT}.`
      : null,
  };
}
