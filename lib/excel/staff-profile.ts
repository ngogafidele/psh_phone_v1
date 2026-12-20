import { type TableSheet, toKigaliWallClock } from "@/lib/excel/workbook";
import {
  EMPLOYMENT_TYPE_LABELS,
  formatDate,
  GENDER_LABELS,
  LEAVE_STATUS_LABELS,
  LEAVE_TYPE_LABELS,
  STAFF_ATTENDANCE_STATUS_LABELS,
  STAFF_STATUS_LABELS,
  staffAssignmentRoleLabel,
  staffPositionLabel,
} from "@/lib/format";
import type {
  getStaffAttendance,
  getStaffProfile,
  listStaffAssignments,
  listStaffLeave,
} from "@/lib/queries/staff";
import { yearsOfService } from "@/lib/queries/staff";
import { SchoolCategory, type StaffPosition } from "@/lib/generated/prisma/enums";
import { workingDaysBetween } from "@/lib/staff";
import { wordingFor, type Wording } from "@/lib/wording";

/**
 * One staff member's profile as tables (2026-10-27): their details, this
 * year's posts, this term's attendance and their leave, as the profile page
 * shows them. Only those who may open the profile may download it.
 */

type Member = NonNullable<Awaited<ReturnType<typeof getStaffProfile>>>;
type Assignment = Awaited<ReturnType<typeof listStaffAssignments>>[number];
type Attendance = Awaited<ReturnType<typeof getStaffAttendance>>;
type AttendanceRecord = Attendance["records"][number];
type Leave = Awaited<ReturnType<typeof listStaffLeave>>[number];

type Detail = { label: string; value: string | null };

export function staffDetailsTable(
  member: Member,
  /** The school's position labels (`positionLabelsFor`). */
  positionLabels?: Record<StaffPosition, string>,
): TableSheet<Detail> {
  const service = yearsOfService(member.hireDate, member.endDate);

  const details: Detail[] = [
    { label: "Staff ID", value: member.staffNumber },
    { label: "Name", value: member.name },
    { label: "Status", value: STAFF_STATUS_LABELS[member.status] },
    { label: "Position", value: staffPositionLabel(member, positionLabels) },
    { label: "Contract", value: EMPLOYMENT_TYPE_LABELS[member.employmentType] },
    { label: "Department", value: member.department },
    { label: "Qualification", value: member.qualification },
    { label: "Hire date", value: formatDate(member.hireDate) },
    { label: "Service", value: `${service} ${service === 1 ? "year" : "years"}` },
    { label: "End date", value: member.endDate ? formatDate(member.endDate) : null },
    { label: "Gender", value: GENDER_LABELS[member.gender] },
    { label: "Date of birth", value: member.dateOfBirth ? formatDate(member.dateOfBirth) : null },
    { label: "Phone", value: member.phone },
    { label: "Email", value: member.email },
  ];

  return {
    name: "Details",
    title: "Staff Details",
    meta: [`${member.name} · Staff ID ${member.staffNumber}`],
    columns: [
      { header: "Detail", width: 16, value: (d) => d.label },
      { header: "Value", width: 44, value: (d) => d.value, format: "text" },
    ],
    rows: details,
  };
}

export function staffAssignmentsTable(
  assignments: Assignment[],
  wording: Wording = wordingFor({ category: SchoolCategory.GENERAL_EDUCATION }),
): TableSheet<Assignment> {
  return {
    name: "Assignments",
    title: "Assignments",
    meta: [
      assignments[0] ? `Academic year ${assignments[0].academicYear.name}. Ended posts are kept as history.` : null,
    ],
    columns: [
      { header: "Role", width: 16, value: (a) => staffAssignmentRoleLabel(a.role, wording) },
      { header: wording.Class, width: 18, value: (a) => a.class.name },
      { header: wording.Subject, width: 24, value: (a) => a.subject?.name ?? null },
      // Moments, not dates: read as the day it was in Kigali.
      { header: "Assigned", width: 12, value: (a) => toKigaliWallClock(a.assignedAt), format: "date" },
      { header: "Ended", width: 12, value: (a) => toKigaliWallClock(a.endedAt), format: "date" },
      { header: "Status", width: 10, value: (a) => (a.isActive ? "Active" : "Ended") },
    ],
    rows: assignments,
    footnote: assignments.length === 0 ? "No assignments this academic year." : null,
  };
}

export function staffAttendanceTable(attendance: Attendance): TableSheet<AttendanceRecord> {
  const { summary } = attendance;

  return {
    name: "Attendance",
    title: "Attendance",
    meta: [
      attendance.term
        ? `${attendance.term.name}: ${summary.recorded} days recorded · ${summary.present} present, ${summary.late} late, ${summary.absent} absent, ${summary.excused} excused, ${summary.onLeave} on leave${summary.attendanceRate === null ? "" : ` · attendance ${summary.attendanceRate}%`}`
        : "No current term.",
    ],
    columns: [
      { header: "Date", width: 12, value: (r) => r.date, format: "date" },
      { header: "Status", width: 12, value: (r) => STAFF_ATTENDANCE_STATUS_LABELS[r.status] },
      { header: "Minutes late", width: 13, value: (r) => r.minutesLate, format: "integer" },
      { header: "Notes", width: 32, value: (r) => r.notes },
      { header: "Recorded by", width: 22, value: (r) => r.recordedBy.name },
    ],
    rows: attendance.records,
    footnote: attendance.records.length === 0 ? "No attendance recorded this term." : null,
  };
}

export function staffLeaveTable(leave: Leave[]): TableSheet<Leave> {
  return {
    name: "Leave",
    title: "Leave",
    meta: ["Working days are counted from the dates, weekends excluded."],
    columns: [
      { header: "Type", width: 14, value: (l) => LEAVE_TYPE_LABELS[l.type] },
      { header: "From", width: 12, value: (l) => l.startDate, format: "date" },
      { header: "To", width: 12, value: (l) => l.endDate, format: "date" },
      { header: "Working days", width: 13, value: (l) => workingDaysBetween(l.startDate, l.endDate), format: "integer" },
      { header: "Reason", width: 26, value: (l) => l.reason },
      { header: "Status", width: 11, value: (l) => LEAVE_STATUS_LABELS[l.status] },
      { header: "Requested by", width: 20, value: (l) => l.requestedBy.name },
      { header: "Decided by", width: 20, value: (l) => l.decidedBy?.name ?? null },
      { header: "Decision note", width: 26, value: (l) => l.decisionNote },
    ],
    rows: leave,
    footnote: leave.length === 0 ? "No leave requests." : null,
  };
}
