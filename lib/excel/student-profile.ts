import type { TableSheet } from "@/lib/excel/workbook";
import { formatDate, GENDER_LABELS, STUDENT_STATUS_LABELS } from "@/lib/format";
import { SchoolCategory } from "@/lib/generated/prisma/enums";
import type { getStudentProfile } from "@/lib/queries/students";
import { wordingFor, type Wording } from "@/lib/wording";

/**
 * One student's profile as tables (2026-10-27): their details and contacts,
 * then this year's enrolments, as the profile page shows them.
 */

type Profile = NonNullable<Awaited<ReturnType<typeof getStudentProfile>>>;
type Enrollment = Profile["enrollments"][number];
type Detail = { label: string; value: string | null };

/** General Education's words, for a caller that passes none. */
const GENERAL_WORDING = wordingFor({ category: SchoolCategory.GENERAL_EDUCATION });

export function studentDetailsTable(
  profile: Profile,
  wording: Wording = GENERAL_WORDING,
): TableSheet<Detail> {
  const { student, currentEnrollment } = profile;

  const details: Detail[] = [
    { label: "Student ID", value: student.studentNumber },
    { label: "Name", value: student.name },
    { label: "Status", value: STUDENT_STATUS_LABELS[student.status] },
    { label: "Gender", value: student.gender ? GENDER_LABELS[student.gender] : null },
    { label: "Date of birth", value: student.dateOfBirth ? formatDate(student.dateOfBirth) : null },
    { label: "Admission date", value: formatDate(student.admissionDate) },
    {
      label: `Current ${wording.class}`,
      value: currentEnrollment
        ? `${currentEnrollment.class.name} · ${currentEnrollment.class.level}`
        : null,
    },
    { label: "Academic year", value: currentEnrollment?.academicYear.name ?? null },
    { label: "Parent 1", value: student.parent1Name },
    { label: "Parent 1 phone", value: student.parent1Phone },
    { label: "Parent 2", value: student.parent2Name },
    { label: "Parent 2 phone", value: student.parent2Phone },
    { label: "Student phone", value: student.phone },
    { label: "Student email", value: student.email },
    {
      label: "Address",
      value:
        [student.village, student.cell, student.sector, student.district]
          .filter(Boolean)
          .join(", ") || null,
    },
  ];

  return {
    name: "Details",
    title: "Student Details",
    meta: [`${student.name} · Student ID ${student.studentNumber}`],
    columns: [
      { header: "Detail", width: 16, value: (d) => d.label },
      { header: "Value", width: 44, value: (d) => d.value, format: "text" },
    ],
    rows: details,
  };
}

export function studentEnrollmentsTable(
  profile: Profile,
  wording: Wording = GENERAL_WORDING,
): TableSheet<Enrollment> {
  return {
    name: "Enrolments",
    title: "Enrolment History",
    meta: ["This academic year. Ended enrolments are kept, never overwritten."],
    columns: [
      { header: wording.Class, width: 20, value: (e) => e.class.name },
      { header: "From", width: 12, value: (e) => e.enrolledAt, format: "date" },
      { header: "To", width: 12, value: (e) => e.endedAt, format: "date" },
      { header: "Status", width: 10, value: (e) => (e.isActive ? "Current" : "Ended") },
    ],
    rows: profile.enrollments,
    footnote: profile.enrollments.length === 0 ? "No enrolments recorded for the current academic year." : null,
  };
}
