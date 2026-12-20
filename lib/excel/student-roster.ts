import {
  addTableSheet,
  createWorkbook,
  type SheetColumn,
} from "@/lib/excel/workbook";
import {
  formatDateTime,
  GENDER_LABELS,
  STUDENT_STATUS_LABELS,
} from "@/lib/format";
import {
  ROSTER_EXPORT_LIMIT,
  type RosterStudent,
} from "@/lib/queries/students";
import { SchoolCategory } from "@/lib/generated/prisma/enums";
import { wordingFor, type Wording } from "@/lib/wording";

/**
 * The student roster as a workbook — the Excel twin of
 * `lib/pdf/student-roster.ts`, taking the same options so both routes read
 * alike.
 *
 * It carries more than the PDF: admission date, both parents and the address.
 * A PDF is for printing and has a page width to fit; a spreadsheet is for
 * sorting, filtering and mail-merging, where a column nobody needs costs
 * nothing. Neither shows the date of birth (2026-10-26, as the on-screen
 * rosters): Parent 1's phone is what the school looks a student up for.
 */

export type RosterWorkbookOptions = {
  schoolName: string;
  documentTitle: string;
  subtitle?: string | null;
  academicYearName: string | null;
  termName: string | null;
  filterSummary: string | null;
  total: number;
  truncated: boolean;
  generatedAt: Date;
  /** Dropped on a class roster, where every row is the same class. */
  showEnrolment?: boolean;
  /** The school's words for a class; General Education when omitted. */
  wording?: Wording;
};

export function buildStudentRosterWorkbook(
  students: RosterStudent[],
  options: RosterWorkbookOptions,
) {
  const workbook = createWorkbook(options.schoolName);
  const w = options.wording ?? wordingFor({ category: SchoolCategory.GENERAL_EDUCATION });

  const columns: SheetColumn<RosterStudent>[] = [
    { header: "#", width: 6, value: (_s, i) => i + 1, format: "integer" },
    { header: "Student ID", width: 15, value: (s) => s.studentNumber, format: "text" },
    { header: "Name", width: 30, value: (s) => s.name },
    ...(options.showEnrolment === false
      ? []
      : [
          {
            header: "Enrolment",
            width: 16,
            value: (s: RosterStudent) => s.className ?? "Not enrolled",
          },
        ]),
    { header: "Gender", width: 9, value: (s) => (s.gender ? GENDER_LABELS[s.gender] : null) },
    { header: "Admission date", width: 14, value: (s) => s.admissionDate, format: "date" },
    { header: "Status", width: 12, value: (s) => STUDENT_STATUS_LABELS[s.status] },
    { header: "Parent 1", width: 22, value: (s) => s.parent1Name },
    { header: "Parent 1 phone", width: 15, value: (s) => s.parent1Phone, format: "text" },
    { header: "Parent 2", width: 22, value: (s) => s.parent2Name },
    { header: "Parent 2 phone", width: 15, value: (s) => s.parent2Phone, format: "text" },
    { header: "District", width: 14, value: (s) => s.district },
    { header: "Sector", width: 14, value: (s) => s.sector },
    { header: "Cell", width: 14, value: (s) => s.cell },
    { header: "Village", width: 14, value: (s) => s.village },
  ];

  addTableSheet(workbook, {
    name: options.subtitle ? `${w.Class} roster` : "Students",
    title: `${options.schoolName} — ${options.documentTitle}`,
    meta: [
      options.subtitle,
      [options.academicYearName, options.termName].filter(Boolean).join(" · ") || null,
      options.filterSummary ? `Filtered: ${options.filterSummary}` : null,
      `${options.total} ${options.total === 1 ? "student" : "students"} · generated ${formatDateTime(options.generatedAt)}`,
    ],
    columns,
    rows: students,
    footnote: options.truncated
      ? `Truncated: ${options.total} students match, and this file lists the first ${ROSTER_EXPORT_LIMIT}.`
      : null,
  });

  return workbook;
}
