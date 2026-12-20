import { SMS_STATUS_LABELS } from "@/lib/messaging/status-labels";
import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";
import { decisionStanding } from "@/lib/discipline";
import { addTableSheet, createWorkbook, type TableSheet } from "@/lib/excel/workbook";
import {
  formatDateTime,
  STUDENT_STATUS_LABELS,
  VIOLATION_CATEGORY_LABELS,
} from "@/lib/format";
import { SchoolCategory, type ViolationCategory } from "@/lib/generated/prisma/enums";
import { wordingFor, type Wording } from "@/lib/wording";
import {
  decisionReasons,
  type BelowRedLineStudent,
  type DisciplineDashboard,
  type ExpelledFromClass,
  type getStudentDisciplineProfile,
  type getStudentTermHistory,
  type StudentDecision,
  type StudentWithPoints,
} from "@/lib/queries/discipline";

/**
 * Discipline as workbooks: a class's standing for the term, and one student's
 * record. Every figure is the derived one the pages show — points come from
 * the records, never from a stored total — so the file and the screen cannot
 * disagree.
 */

/** The words when the caller gives none: General Education's. */
const GENERAL_WORDING = wordingFor({ category: SchoolCategory.GENERAL_EDUCATION });

type DashboardClass = DisciplineDashboard["classes"][number];

/** The Discipline dashboard's classes, each with its average for the term. */
export function disciplineClassesTable(
  dashboard: DisciplineDashboard,
  wording: Wording = GENERAL_WORDING,
): TableSheet<DashboardClass> {
  return {
    name: wording.Classes,
    title: wording.Classes,
    meta: [dashboard.termName ? `Average points of ${DISCIPLINE_STARTING_POINTS}, ${dashboard.termName}.` : null],
    columns: [
      { header: wording.Class, width: 20, value: (c) => c.name },
      { header: wording.Level, width: 12, value: (c) => c.level },
      { header: "Students", width: 10, value: (c) => c.studentCount, format: "integer" },
      { header: "Average points", width: 15, value: (c) => c.averagePoints },
      { header: "With deductions", width: 16, value: (c) => c.studentsWithDeductions, format: "integer" },
      // Only for a school with a red line (2026-11-28), as on the page.
      ...(dashboard.redLine !== null
        ? [
            {
              header: "Below red line",
              width: 15,
              value: (c: DashboardClass) => c.belowRedLine,
              format: "integer" as const,
            },
            {
              header: "Need a decision",
              width: 16,
              value: (c: DashboardClass) => c.needsDecision,
              format: "integer" as const,
            },
          ]
        : []),
    ],
    rows: dashboard.classes,
    footnote: dashboard.classes.length === 0 ? `No ${wording.classes} yet.` : null,
  };
}

/** The students under the red line this term, lowest first (2026-11-28). */
export function belowRedLineTable(
  dashboard: DisciplineDashboard,
  wording: Wording = GENERAL_WORDING,
): TableSheet<BelowRedLineStudent> {
  return {
    name: "Decisions",
    title: "Decisions to Take",
    meta: [
      `${
        dashboard.redLine !== null
          ? `Under ${dashboard.redLine} of ${DISCIPLINE_STARTING_POINTS} points, or with`
          : "With"
      } a violation that came with a decision${
        dashboard.termName ? `, ${dashboard.termName}` : ""
      }. Those needing a decision first.`,
    ],
    columns: [
      { header: "Student ID", width: 15, value: (s) => s.studentNumber, format: "text" },
      { header: "Name", width: 28, value: (s) => s.name },
      { header: wording.Class, width: 20, value: (s) => s.className },
      { header: "Points", width: 9, value: (s) => s.current, format: "integer" },
      {
        header: "Decision",
        width: 18,
        value: (s) => (s.standing === "needs-decision" ? "Needs a decision" : "Decision taken"),
      },
      { header: "Why", width: 40, value: (s) => decisionReasons(s).join("; ") },
    ],
    rows: dashboard.belowRedLine,
    footnote: dashboard.belowRedLine.length === 0 ? "No student needs a decision." : null,
  };
}

/**
 * The students expelled from a class (2026-11-28), for the class downloads
 * that list it below the roster, as the pages do. Not counted in the class.
 */
export function expelledFromClassTable(
  students: ExpelledFromClass[],
  className: string,
  wording: Wording = GENERAL_WORDING,
): TableSheet<ExpelledFromClass> {
  return {
    name: "Expelled",
    title: `Expelled from ${className}`,
    meta: [`No longer enrolled: not counted in the ${wording.class}'s figures.`],
    columns: [
      { header: "Student ID", width: 15, value: (s) => s.studentNumber, format: "text" },
      { header: "Name", width: 28, value: (s) => s.name },
      { header: "Expelled on", width: 13, value: (s) => s.expelledAt, format: "date" },
      { header: "Decision", width: 26, value: (s) => s.decision },
    ],
    rows: students,
  };
}

type ClassDisciplineOptions = {
  className: string;
  level: string;
  termName: string;
  average: number | null;
  /** The school's red line, or null when it has none (2026-11-28). */
  redLine: number | null;
  /** Each student's latest decision this term, at its points (latestDecisionPoints). */
  decided: Map<string, number>;
  /** How many violations each student has whose decision is still open. */
  openProposals?: Map<string, number>;
  generatedAt: Date;
  /** The school's words; General Education's when not given. */
  wording?: Wording;
};

/** A class's standing for the term, for the workbook and the PDF alike. */
export function classDisciplineTable(
  roster: StudentWithPoints[],
  options: ClassDisciplineOptions,
): TableSheet<StudentWithPoints> {
  return {
    name: "Discipline",
    title: `${(options.wording ?? GENERAL_WORDING).Class} Discipline`,
    meta: [
      `${options.className} · ${options.level} · ${options.termName}`,
      `${(options.wording ?? GENERAL_WORDING).Class} average: ${options.average === null ? "—" : Math.round(options.average * 10) / 10} of ${DISCIPLINE_STARTING_POINTS}. Sorted by points, lowest first.`,
      options.redLine === null ? null : `Red line: ${options.redLine} points.`,
      `Generated ${formatDateTime(options.generatedAt)}`,
    ],
    columns: [
      { header: "#", width: 6, value: (_s, i) => i + 1, format: "integer" },
      { header: "Student ID", width: 15, value: (s) => s.studentNumber, format: "text" },
      { header: "Name", width: 28, value: (s) => s.name },
      { header: "Status", width: 12, value: (s) => STUDENT_STATUS_LABELS[s.status] },
      { header: "Points", width: 9, value: (s) => s.points.current, format: "integer" },
      { header: "Deducted", width: 10, value: (s) => s.points.deducted, format: "integer" },
      { header: "Violations", width: 11, value: (s) => s.violationCount, format: "integer" },
      ...(options.redLine !== null
        ? [
            {
              header: "Red line",
              width: 18,
              value: (s: StudentWithPoints) => {
                const standing = decisionStanding(
                  s.points.current,
                  options.redLine,
                  options.decided.get(s.id) ?? null,
                  options.openProposals?.get(s.id) ?? 0,
                );

                return standing === "needs-decision"
                  ? "Needs a decision"
                  : standing === "decided"
                    ? "Decision taken"
                    : "";
              },
            },
          ]
        : []),
    ],
    rows: roster,
  };
}

type Profile = NonNullable<Awaited<ReturnType<typeof getStudentDisciplineProfile>>>;
type TermHistory = Awaited<ReturnType<typeof getStudentTermHistory>>;

export function buildStudentDisciplineWorkbook(
  profile: Profile,
  history: TermHistory,
  options: { schoolName: string; termName: string; generatedAt: Date },
  decisions: StudentDecision[] = [],
) {
  const workbook = createWorkbook(options.schoolName);
  const { student, currentClass, records, points } = profile;

  const meta = [
    `${student.name} · Student ID ${student.studentNumber}${currentClass ? ` · ${currentClass.name}` : ""}`,
    `${options.termName}: ${points.current} of ${points.startingPoints} points`,
    `Generated ${formatDateTime(options.generatedAt)}`,
  ];

  addTableSheet(workbook, {
    name: "Records",
    title: `${options.schoolName} — Discipline Record`,
    meta,
    columns: [
      { header: "Date", width: 12, value: (r) => r.occurredAt, format: "date" },
      { header: "Violation", width: 28, value: (r) => r.violation.name },
      { header: "Category", width: 13, value: (r) => VIOLATION_CATEGORY_LABELS[r.violation.category] },
      // The deduction recorded at the time, not the violation's current tariff.
      { header: "Points deducted", width: 15, value: (r) => r.pointsDeducted, format: "integer" },
      { header: "Notes", width: 40, value: (r) => r.notes },
      { header: "Recorded by", width: 22, value: (r) => r.recordedBy.name },
      {
        header: "Parent SMS",
        width: 14,
        // Records list their SMS newest first; the first is where it got to.
        value: (r) => (r.smsMessages[0] ? SMS_STATUS_LABELS[r.smsMessages[0].status] : null),
      },
    ],
    rows: records,
    footnote: records.length === 0 ? "No violations recorded this term." : null,
  });

  addTableSheet(workbook, {
    name: "Terms",
    title: `${options.schoolName} — Points by Term`,
    meta: [meta[0]],
    columns: [
      { header: "Term", width: 16, value: (t) => (t.isCurrent ? `${t.name} (current)` : t.name) },
      { header: "Points", width: 9, value: (t) => t.points.current, format: "integer" },
      { header: "Deducted", width: 10, value: (t) => t.points.deducted, format: "integer" },
      { header: "Violations", width: 11, value: (t) => t.violationCount, format: "integer" },
    ],
    rows: history,
  });

  // Every decision standing for the student, every term (2026-11-28), only
  // when there is one: a sheet saying "none" for most students would be noise.
  if (decisions.length > 0) {
    addTableSheet(workbook, {
      name: "Decisions",
      title: `${options.schoolName} — Decisions`,
      meta: [meta[0]],
      columns: [
        { header: "Decided", width: 12, value: (d) => d.decidedAt, format: "date" },
        { header: "Term", width: 20, value: (d) => `${d.term.name} ${d.term.academicYear.name}` },
        { header: "Decision", width: 26, value: (d) => d.decisionType.name },
        { header: "Expelled", width: 10, value: (d) => (d.expelledStudent ? "Yes" : "") },
        { header: "From", width: 12, value: (d) => d.startsOn, format: "date" },
        { header: "To", width: 12, value: (d) => d.endsOn, format: "date" },
        { header: "Points then", width: 12, value: (d) => d.pointsAtDecision, format: "integer" },
        { header: "Red line then", width: 13, value: (d) => d.redLineAtDecision, format: "integer" },
        {
          header: "For violation",
          width: 26,
          value: (d) => (d.disciplineRecord ? d.disciplineRecord.violation.name : null),
        },
        { header: "Notes", width: 40, value: (d) => d.notes },
        { header: "Decided by", width: 22, value: (d) => d.decidedBy.name },
        {
          header: "Parent SMS",
          width: 14,
          value: (d) => (d.smsMessages[0] ? SMS_STATUS_LABELS[d.smsMessages[0].status] : null),
        },
      ],
      rows: decisions,
    });
  }

  return workbook;
}

/** A violation as the downloads list it: what the school records, and its cost. */
export type ViolationListEntry = {
  name: string;
  category: ViolationCategory;
  defaultDeduction: number;
  description: string | null;
  isActive: boolean;
  /** The decision it comes with (2026-11-28), or none. */
  decisionType?: { name: string } | null;
};

/**
 * The school's violations (2026-10-27), in the order the Violations page
 * lists them: active first, then retired, each by name.
 */
export function buildViolationsWorkbook(
  violations: ViolationListEntry[],
  options: { schoolName: string; generatedAt: Date },
) {
  const workbook = createWorkbook(options.schoolName);
  const active = violations.filter((violation) => violation.isActive).length;

  addTableSheet(workbook, {
    name: "Violations",
    title: `${options.schoolName} — Violations`,
    meta: [
      `${active} active, ${violations.length - active} retired. Each student starts every term with ${DISCIPLINE_STARTING_POINTS} points; the recorder may deduct fewer than shown, down to 0.`,
      `Generated ${formatDateTime(options.generatedAt)}`,
    ],
    columns: [
      { header: "#", width: 6, value: (_v, i) => i + 1, format: "integer" },
      { header: "Violation", width: 34, value: (v) => v.name },
      { header: "Category", width: 13, value: (v) => VIOLATION_CATEGORY_LABELS[v.category] },
      { header: "Points deducted", width: 15, value: (v) => v.defaultDeduction, format: "integer" },
      { header: "Comes with a decision", width: 24, value: (v) => v.decisionType?.name ?? null },
      { header: "Description", width: 48, value: (v) => v.description },
      { header: "Status", width: 10, value: (v) => (v.isActive ? "Active" : "Retired") },
    ],
    rows: violations,
    footnote: violations.length === 0 ? "No violations are configured." : null,
  });

  return workbook;
}
