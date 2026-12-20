import { type TableSheet, toKigaliWallClock } from "@/lib/excel/workbook";
import type { listDeleted } from "@/lib/queries/deleted";

/**
 * What System Monitors deleted in a school (2026-10-27), as the Deleted page
 * lists it: students, staff members and discipline records, newest first.
 */

type Deleted = Awaited<ReturnType<typeof listDeleted>>;
type DeletedStudent = Deleted["students"][number];
type DeletedStaff = Deleted["staff"][number];
type DeletedRecord = Deleted["records"][number];

const deletedColumns = <T extends { deletedAt: Date | null; deletedBy: { name: string } | null }>() => [
  { header: "Deleted", width: 17, value: (row: T) => toKigaliWallClock(row.deletedAt), format: "datetime" as const },
  { header: "Deleted by", width: 20, value: (row: T) => row.deletedBy?.name ?? null },
];

export function deletedStudentsTable(students: DeletedStudent[]): TableSheet<DeletedStudent> {
  return {
    name: "Students",
    title: "Deleted Students",
    meta: ["Times are Kigali time."],
    columns: [
      { header: "Student ID", width: 15, value: (s) => s.studentNumber, format: "text" },
      { header: "Name", width: 26, value: (s) => s.name },
      ...deletedColumns<DeletedStudent>(),
    ],
    rows: students,
    footnote: students.length === 0 ? "No deleted students." : null,
  };
}

export function deletedStaffTable(staff: DeletedStaff[]): TableSheet<DeletedStaff> {
  return {
    name: "Staff",
    title: "Deleted Staff",
    columns: [
      { header: "Staff ID", width: 15, value: (m) => m.staffNumber, format: "text" },
      { header: "Name", width: 26, value: (m) => m.name },
      ...deletedColumns<DeletedStaff>(),
    ],
    rows: staff,
    footnote: staff.length === 0 ? "No deleted staff members." : null,
  };
}

export function deletedRecordsTable(records: DeletedRecord[]): TableSheet<DeletedRecord> {
  return {
    name: "Discipline records",
    title: "Deleted Discipline Records",
    columns: [
      { header: "Violation", width: 24, value: (r) => r.violation.name },
      { header: "Points", width: 8, value: (r) => r.pointsDeducted, format: "integer" },
      { header: "Date", width: 12, value: (r) => r.occurredAt, format: "date" },
      { header: "Term", width: 20, value: (r) => `${r.term.name}, ${r.term.academicYear.name}` },
      {
        header: "Student",
        width: 26,
        value: (r) => `${r.student.name}${r.student.deletedAt ? " (student deleted)" : ""}`,
      },
      { header: "Student ID", width: 15, value: (r) => r.student.studentNumber, format: "text" },
      ...deletedColumns<DeletedRecord>(),
    ],
    rows: records,
    footnote: records.length === 0 ? "No deleted discipline records." : null,
  };
}
