import { Users } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  DecisionStandingBadge,
  PointsBadge,
  PointsBar,
} from "@/components/discipline/points-badge";
import { EditClassDeductionDialog } from "@/components/discipline/edit-class-deduction-dialog";
import { RecordClassViolationDialog } from "@/components/discipline/record-class-violation-dialog";
import { RecordViolationDialog } from "@/components/discipline/record-violation-dialog";
import { ExpelledFromClassSection } from "@/components/students/expelled-from-class";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { ContextChip, PageHeader } from "@/components/layout/page-header";
import { ConfirmActionButton } from "@/components/shared/confirm-action-button";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { undoClassDeductionAction } from "@/lib/actions/deletions";
import { canUseFeature, requireSchoolAccess } from "@/lib/authz";
import { canManageDiscipline, canManageViolations } from "@/lib/queries/staff";
import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";
import {
  CLASS_DEDUCTION_VIOLATION_NAME,
  decisionStanding,
  isBelowRedLine,
} from "@/lib/discipline";
import { formatDate, formatNumber, kigaliIsoDate } from "@/lib/format";
import { getAcademicContext } from "@/lib/queries/academic";
import {
  averagePoints,
  findDisciplineClass,
  getClassDisciplineRoster,
  getDisciplineSettings,
  latestDecisionPoints,
  listActiveViolations,
  listExpelledFromClass,
  openProposals,
  listClassDeductions,
} from "@/lib/queries/discipline";
import { getWallet } from "@/lib/queries/messaging";
import { wordingFor } from "@/lib/wording";

type Params = PageProps<"/schools/[schoolId]/discipline/classes/[classId]">;

export async function generateMetadata(props: Params): Promise<Metadata> {
  const { schoolId, classId } = await props.params;
  const { school } = await requireSchoolAccess(schoolId);
  const entry = await findDisciplineClass(school.id, classId);

  return { title: entry ? `${entry.name} · Discipline` : "Discipline" };
}

export default async function DisciplineClassPage(props: Params) {
  const { schoolId, classId } = await props.params;
  const access = await requireSchoolAccess(schoolId);
  const { school } = access;
  const w = wordingFor(school);
  // A violation for the whole class (2026-11-12): administrators, System
  // Monitors and Discipline managers (2026-12-16); the actions decide again.
  const canRecordForClass = await canManageDiscipline(access);
  // The empty Record Violation's "Add violation" link (2026-12-10: matrons and patrons too).
  const canAddViolations = await canManageViolations(access);
  const isMonitor = access.role === "SYSTEM_MONITOR";
  // Messaging switched off for the school means no texts to parents from here.
  const canText = await canUseFeature(access, "messaging");

  // Scoped to the school: another school's classId is simply not found.
  const entry = await findDisciplineClass(school.id, classId);

  if (!entry) {
    notFound();
  }

  const { term } = await getAcademicContext(school.id);

  const roster = term
    ? await getClassDisciplineRoster(school.id, entry.id, term.id)
    : [];

  const average = averagePoints(roster);
  const isoDate = (date: Date) => date.toISOString().slice(0, 10);
  // Kigali's today, not UTC's (DI-33).
  const today = kigaliIsoDate();

  // Only in the class's own year: a date in another year's term is refused.
  const offerClassViolation =
    canRecordForClass &&
    term !== null &&
    term.academicYearId === entry.academicYearId &&
    roster.length > 0;

  const [activeViolations, classDeductions, smsBalance, { redLine }, expelled] = await Promise.all([
    // For everyone: each row has its own Record button (DI-05).
    term ? listActiveViolations(school.id) : [],
    canRecordForClass && term ? listClassDeductions(school.id, entry.id, term.id) : [],
    // Shown beside "Text Parent 1" (DI-28).
    canText && term && roster.length > 0
      ? getWallet(school.id).then((wallet) => wallet.balance)
      : null,
    getDisciplineSettings(school.id),
    listExpelledFromClass(school.id, entry.id),
  ]);

  // Where each student stands against the red line this term (2026-11-28):
  // only those below it are asked about their latest decision.
  const [decided, proposals] = term
    ? await Promise.all([
        latestDecisionPoints(
          school.id,
          term.id,
          roster
            .filter((student) => isBelowRedLine(student.points.current, redLine))
            .map((student) => student.id),
        ),
        // Violations whose decision is still to be taken (2026-11-28).
        openProposals(school.id, term.id, roster.map((student) => student.id)),
      ])
    : [new Map<string, number>(), new Map<string, unknown[]>()];
  const standingOf = (student: (typeof roster)[number]) =>
    decisionStanding(
      student.points.current,
      redLine,
      decided.get(student.id) ?? null,
      proposals.get(student.id)?.length ?? 0,
    );
  const needsCount = roster.filter(
    (student) => standingOf(student) === "needs-decision",
  ).length;

  // The whole-class dialog. None configured is fine: points can be taken for
  // a written reason. The one kept for written reasons is offered as "Another
  // reason", not by name, should a school have made it active.
  const violations = canRecordForClass
    ? activeViolations.filter((violation) => violation.name !== CLASS_DEDUCTION_VIOLATION_NAME)
    : [];

  type RosterRow = (typeof roster)[number];

  // One definition for the table and the phone cards (DI-06): the whole card
  // opens the student, and Record sits on it, one tap from the list.
  const rosterColumns: ResponsiveColumn<RosterRow>[] = [
    {
      key: "name",
      header: "Name",
      card: "title",
      cell: (student) => student.name,
      className: "min-w-40 whitespace-normal",
    },
    {
      key: "studentNumber",
      header: "Student ID",
      card: "meta",
      cell: (student) => <span className="font-mono text-xs">{student.studentNumber}</span>,
    },
    {
      key: "points",
      header: "Points",
      card: "badge",
      headClassName: "w-40",
      cell: (student) => (
        <div className="space-y-1.5">
          <span className="flex flex-wrap items-center gap-2">
            <PointsBadge current={student.points.current} className="text-sm" />
            <DecisionStandingBadge standing={standingOf(student)} />
          </span>
          <span className="hidden md:block">
            <PointsBar current={student.points.current} redLine={redLine} />
          </span>
        </div>
      ),
    },
    {
      key: "deducted",
      header: "Deducted",
      card: "meta",
      numeric: true,
      cell: (student) =>
        student.points.deducted === 0 ? null : (
          <span className="text-danger-strong">−{student.points.deducted}</span>
        ),
    },
    {
      key: "violations",
      header: "Violations",
      card: "meta",
      numeric: true,
      cell: (student) =>
        student.violationCount === 0
          ? null
          : `${formatNumber(student.violationCount)} ${
              student.violationCount === 1 ? "violation" : "violations"
            }`,
    },
    ...(term
      ? [
          {
            key: "record",
            header: <span className="sr-only">Record</span>,
            headClassName: "w-px",
            card: "actions" as const,
            cell: (student: RosterRow) => (
              <RecordViolationDialog
                trigger="row"
                schoolId={school.id}
                studentId={student.id}
                studentName={student.name}
                className={entry.name}
                violations={activeViolations}
                termName={term.name}
                // Not on this page's rows; the server checks it anyway.
                hasParent1Phone={null}
                canTextGuardian={canText}
                canEditSms={canRecordForClass}
                canManageViolations={canAddViolations}
                smsBalance={smsBalance}
              />
            ),
          },
        ]
      : []),
  ];

  type Deduction = (typeof classDeductions)[number];

  // The whole-class records as cards on a phone too, so Edit and Undo are in
  // reach (DI-08).
  const deductionColumns = (currentTerm: NonNullable<typeof term>): ResponsiveColumn<Deduction>[] => {
    // A detail the records no longer agree on, after an edit.
    const varies = <span className="text-muted-foreground">Varies</span>;

    return [
      {
        key: "violation",
        header: "Violation",
        card: "title",
        className: "whitespace-normal",
        cell: (deduction) => (
          <>
            {deduction.violationName ?? varies}
            {/* The note every record carries: the reason, for points taken
                without one of the school's violations. */}
            {deduction.notes ? (
              <span className="block text-sm font-normal text-muted-foreground">
                {deduction.notes}
              </span>
            ) : null}
          </>
        ),
      },
      {
        key: "date",
        header: "Date",
        card: "meta",
        className: "whitespace-nowrap",
        cell: (deduction) => (deduction.occurredAt ? formatDate(deduction.occurredAt) : varies),
      },
      {
        key: "points",
        header: "Points each",
        card: "badge",
        numeric: true,
        cell: (deduction) =>
          deduction.points === null ? (
            varies
          ) : deduction.points > 0 ? (
            <span className="font-semibold text-danger-strong">−{deduction.points}</span>
          ) : (
            <span className="text-muted-foreground">0</span>
          ),
      },
      {
        key: "students",
        header: "Students",
        card: "meta",
        numeric: true,
        cell: (deduction) =>
          `${formatNumber(deduction.students)} ${deduction.students === 1 ? "student" : "students"}`,
      },
      {
        key: "recordedBy",
        header: "Recorded by",
        card: "meta",
        className: "text-muted-foreground",
        cell: (deduction) => deduction.recordedBy,
      },
      {
        key: "actions",
        header: <span className="sr-only">Actions</span>,
        card: "actions",
        cell: (deduction) => {
          const what = deduction.notes ?? deduction.violationName ?? "this";
          const students = `${formatNumber(deduction.students)} ${
            deduction.students === 1 ? "student" : "students"
          }`;
          // Editing it (2026-11-12): what its records agree on fills the
          // form; a violation retired since may stay, as recorded.
          const isReason = deduction.violation?.name === CLASS_DEDUCTION_VIOLATION_NAME;
          const own = deduction.violation;
          const editViolations =
            own && !isReason && !own.isActive
              ? [...violations, { ...own, retired: true }]
              : violations;

          return (
            <span className="inline-flex flex-wrap items-center gap-2 md:justify-end">
              <EditClassDeductionDialog
                schoolId={school.id}
                className={entry.name}
                termName={currentTerm.name}
                minDate={isoDate(currentTerm.startDate)}
                maxDate={isoDate(currentTerm.endDate) < today ? isoDate(currentTerm.endDate) : today}
                violations={editViolations}
                wording={w}
                deduction={{
                  id: deduction.id,
                  students: deduction.students,
                  violationId: own?.id ?? null,
                  isReason,
                  points: deduction.points,
                  occurredAt: deduction.occurredAt ? isoDate(deduction.occurredAt) : null,
                  notes: deduction.notes,
                }}
              />
              <ConfirmActionButton
                kind="delete"
                label="Undo"
                title={`Undo ${what} for ${students}?`}
                description={`The record is deleted from each of the ${students} who still ${
                  deduction.students === 1 ? "has" : "have"
                } it, and their points come back at once. ${
                  isMonitor
                    ? "The records are kept, and you can restore them from Deleted on the System page."
                    : "Only a System Monitor can bring them back."
                }`}
                confirmLabel={`Undo for ${students}`}
                success={`Undone for ${students}.`}
                action={undoClassDeductionAction.bind(null, school.id, deduction.id)}
              />
            </span>
          );
        },
      },
    ];
  };

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Discipline", href: `/schools/${school.id}/discipline` },
          { label: entry.name },
        ]}
      />

      <PageHeader
        title={entry.name}
        description={
          term
            ? `${entry.level} · sorted by points, lowest first.`
            : `${entry.level} · no term is currently set for this school.`
        }
        // The term, and the class average beside it (DI-04).
        context={
          term ? (
            <>
              <ContextChip>{term.name}</ContextChip>
              <span className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">{w.Class} average</span>
                {average === null ? (
                  <span className="text-muted-foreground">—</span>
                ) : (
                  <PointsBadge current={average} />
                )}
              </span>
              {redLine !== null ? (
                <ContextChip>
                  Red line: {redLine}
                  {needsCount > 0 ? ` · ${formatNumber(needsCount)} need a decision` : ""}
                </ContextChip>
              ) : null}
            </>
          ) : undefined
        }
        actions={
          <>
            {/* The main action first: on a phone it is the first, widest button. */}
            {offerClassViolation && term ? (
              <RecordClassViolationDialog
                schoolId={school.id}
                classId={entry.id}
                className={entry.name}
                termName={term.name}
                violations={violations}
                canTextGuardians={canText}
                wording={w}
                students={roster
                  .map(({ id, name, studentNumber }) => ({ id, name, studentNumber }))
                  .sort((a, b) => a.name.localeCompare(b.name))}
              />
            ) : null}
            {roster.length > 0 ? (
              <DownloadMenu
                pdf={`/schools/${school.id}/discipline/classes/${entry.id}/export?format=pdf`}
                excel={`/schools/${school.id}/discipline/classes/${entry.id}/export`}
              />
            ) : null}
          </>
        }
      />

      {roster.length === 0 ? (
        <EmptyState
          title={`No students in this ${w.class}`}
          description={`Enrol students under Students before recording discipline for this ${w.class}.`}
          Icon={Users}
        />
      ) : (
        <ResponsiveTable
          label={`Students in ${entry.name}, lowest points first`}
          rows={roster}
          columns={rosterColumns}
          rowKey={(student) => student.id}
          rowHref={(student) => `/schools/${school.id}/discipline/students/${student.id}`}
          className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
        />
      )}

      {classDeductions.length > 0 && term ? (
        <section aria-label={`Recorded for the whole ${w.class}`} className="space-y-3">
          <h2 className="text-lg font-semibold tracking-tight">
            Recorded for the whole {w.class}
          </h2>
          <p className="text-sm text-muted-foreground">
            Violations recorded for this {w.class} at once in {term.name}. Each is on
            every student&apos;s own history, where one student&apos;s record can
            be edited or deleted. Edit here changes it for the whole {w.class}.
          </p>
          <ResponsiveTable
            label={`Recorded for the whole of ${entry.name}`}
            rows={classDeductions}
            columns={deductionColumns(term)}
            rowKey={(deduction) => deduction.id}
            className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
          />
        </section>
      ) : null}

      <ExpelledFromClassSection
        students={expelled}
        className={entry.name}
        studentHref={(studentId) => `/schools/${school.id}/discipline/students/${studentId}`}
        note={`Not counted in the ${w.class} average or the red line figures. Open a student for their record and the decision.`}
        undoSchoolId={canRecordForClass ? school.id : null}
        wording={w}
      />

      <p className="text-sm text-muted-foreground">
        Every student begins each term on {DISCIPLINE_STARTING_POINTS} points.
        Scores are calculated from recorded violations, never stored.
      </p>
    </main>
  );
}
