import { Gavel, OctagonAlert, ShieldAlert, ShieldCheck, UserX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import {
  PointsBadge,
  PointsBar,
  pointsTone,
  RedLineBadge,
} from "@/components/discipline/points-badge";
import { EditRecordDialog } from "@/components/discipline/edit-record-dialog";
import { DecisionTextButton } from "@/components/discipline/decision-text-button";
import { RecordDecisionDialog } from "@/components/discipline/record-decision-dialog";
import { RecordHistoryDialog } from "@/components/discipline/record-history-dialog";
import { UndoExpulsionButton } from "@/components/discipline/undo-expulsion-button";
import { RecordViolationDialog } from "@/components/discipline/record-violation-dialog";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { CheckDeliveryButton } from "@/components/messaging/check-delivery-button";
import { ResendNoticeButton } from "@/components/messaging/resend-notice-button";
import { SmsStatusBadge } from "@/components/messaging/sms-status-badge";
import { ViewSmsButton } from "@/components/messaging/view-sms-button";
import { ContextChip, PageHeader } from "@/components/layout/page-header";
import { Callout } from "@/components/shared/callout";
import { ConfirmActionButton } from "@/components/shared/confirm-action-button";
import { DownloadMenu } from "@/components/shared/download-menu";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { deleteDecisionAction } from "@/app/schools/[schoolId]/(workspace)/discipline/decision-actions";
import { deleteDisciplineRecordAction } from "@/lib/actions/deletions";
import { canUseFeature, requireSchoolAccess } from "@/lib/authz";
import { canManageDiscipline, canManageViolations } from "@/lib/queries/staff";
import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";
import { decisionStanding, isBelowRedLine } from "@/lib/discipline";
import {
  formatDate,
  formatNumber,
  kigaliIsoDate,
  VIOLATION_CATEGORY_LABELS,
} from "@/lib/format";
import { SmsStatus, StudentStatus } from "@/lib/generated/prisma/enums";
import { canResendSms } from "@/lib/messaging/resend-policy";
import { getAcademicContext } from "@/lib/queries/academic";
import {
  getDisciplineSettings,
  getStudentDisciplineProfile,
  getStudentTermHistory,
  listActiveDecisionTypes,
  listActiveViolations,
  listReportTerms,
  listStudentDecisions,
  openProposals,
  type StudentDecision,
} from "@/lib/queries/discipline";
import { getWallet } from "@/lib/queries/messaging";
import { cn } from "@/lib/utils";
import { wordingFor } from "@/lib/wording";

type Params = PageProps<"/schools/[schoolId]/discipline/students/[studentId]">;

export async function generateMetadata(props: Params): Promise<Metadata> {
  const { schoolId, studentId } = await props.params;
  const { school } = await requireSchoolAccess(schoolId);
  const { term } = await getAcademicContext(school.id);

  if (!term) {
    return { title: "Discipline" };
  }

  const profile = await getStudentDisciplineProfile(
    school.id,
    studentId,
    term.id,
  );

  return {
    title: profile
      ? `${profile.student.name} · Discipline`
      : "Discipline",
  };
}

export default async function StudentDisciplinePage(props: Params) {
  const { schoolId, studentId } = await props.params;
  const access = await requireSchoolAccess(schoolId);
  const { school } = access;
  const w = wordingFor(school);
  // Messaging switched off for the school means no guardian texts from here.
  const canText = await canUseFeature(access, "messaging");
  // Resending is paused for school users while Pindo sends (`canResendSms`).
  const canResend = await canResendSms(access.role === "SYSTEM_MONITOR");
  // Deleting a record is for System Monitors only; the action decides again.
  const isMonitor = access.role === "SYSTEM_MONITOR";
  // Administrators, monitors and Discipline managers (2026-12-16): the
  // text before it goes and every text sent (2026-10-30), decisions
  // (2026-11-28), editing any record (2026-10-27) and deleting one
  // (2026-11-11). The actions decide again.
  const managesDiscipline = await canManageDiscipline(access);
  const canEditSms = managesDiscipline;
  // The empty Record Violation's "Add violation" link (2026-12-10: matrons and patrons too).
  const canAddViolations = await canManageViolations(access);

  const { term } = await getAcademicContext(school.id);

  if (!term) {
    notFound();
  }

  // Scoped to the school: another school's studentId is simply not found.
  const profile = await getStudentDisciplineProfile(
    school.id,
    studentId,
    term.id,
  );

  if (!profile) {
    notFound();
  }

  const canDecide = managesDiscipline;

  const [
    violations,
    termHistory,
    reportTerms,
    smsBalance,
    { redLine },
    decisions,
    decisionTypes,
    proposalsByStudent,
  ] = await Promise.all([
    listActiveViolations(school.id),
    getStudentTermHistory(school.id, profile.student.id),
    listReportTerms(school.id, term.id),
    // Shown beside "Text Parent 1" (DI-28).
    canText ? getWallet(school.id).then((wallet) => wallet.balance) : null,
    getDisciplineSettings(school.id),
    listStudentDecisions(school.id, profile.student.id),
    canDecide ? listActiveDecisionTypes(school.id) : [],
    openProposals(school.id, term.id, [profile.student.id]),
  ]);

  const { student, currentClass, records, points } = profile;
  const name = student.name;
  const hasParent1Phone = Boolean(student.parent1Phone?.trim());
  // Where the student stands against the red line this term (2026-11-28):
  // the latest decision standing this term is the first of this term's, as
  // they come newest first.
  const lastDecision = decisions.find((decision) => decision.termId === term.id) ?? null;
  // Violations this term whose decision is still to be taken (2026-11-28).
  const proposals = proposalsByStudent.get(student.id) ?? [];
  // The red line's own standing, apart from proposals: a box can need both.
  const lineStanding = decisionStanding(
    points.current,
    redLine,
    lastDecision?.pointsAtDecision ?? null,
  );
  const standing = decisionStanding(
    points.current,
    redLine,
    lastDecision?.pointsAtDecision ?? null,
    proposals.length,
  );
  const expelled = student.status === StudentStatus.EXPELLED;
  const expulsion = expelled
    ? (decisions.find((decision) => decision.expelledStudent) ?? null)
    : null;

  const decisionDates = (decision: StudentDecision) =>
    decision.startsOn && decision.endsOn
      ? `${formatDate(decision.startsOn)} – ${formatDate(decision.endsOn)}`
      : null;

  const takeDecision =
    canDecide && redLine !== null && !expelled ? (
      <div className="pt-2">
        <RecordDecisionDialog
          schoolId={school.id}
          studentId={student.id}
          studentName={name}
          termName={term.name}
          points={points.current}
          redLine={redLine}
          decisions={decisionTypes}
          canText={canText}
          hasParent1Phone={hasParent1Phone}
          smsBalance={smsBalance}
          // Once decided, taking another is no longer the main thing to do.
          triggerVariant={lineStanding === "decided" ? "outline" : "default"}
          wording={w}
        />
      </div>
    ) : null;

  // One button per violation whose decision is still to be taken, opening
  // on the decision it proposed (2026-11-28).
  const takeForRecord = (proposal: (typeof proposals)[number]) =>
    canDecide && !expelled ? (
      <RecordDecisionDialog
        schoolId={school.id}
        studentId={student.id}
        studentName={name}
        termName={term.name}
        points={points.current}
        redLine={redLine}
        decisions={decisionTypes}
        canText={canText}
        hasParent1Phone={hasParent1Phone}
        smsBalance={smsBalance}
        forRecord={{
          id: proposal.recordId,
          label: `${proposal.violationName} on ${formatDate(proposal.occurredAt)}`,
          decisionTypeId: proposal.decisionTypeId,
        }}
        wording={w}
      />
    ) : null;

  // Every decision standing for the student, every term (2026-11-28).
  const decisionColumns: ResponsiveColumn<StudentDecision>[] = [
    {
      key: "decision",
      header: "Decision",
      card: "title",
      className: "min-w-40 whitespace-normal",
      // The term and any dates beneath the name, so the table fits beside
      // its Parent SMS column.
      cell: (decision) => (
        <span className="space-y-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span>{decision.decisionType.name}</span>
            {decision.expelledStudent ? <StatusBadge tone="danger">Expelled</StatusBadge> : null}
          </span>
          <span className="block text-sm font-normal text-muted-foreground">
            {decision.term.name} {decision.term.academicYear.name}
            {decisionDates(decision) ? ` · ${decisionDates(decision)}` : null}
            {decision.disciplineRecord
              ? ` · for ${decision.disciplineRecord.violation.name} on ${formatDate(decision.disciplineRecord.occurredAt)}`
              : null}
          </span>
        </span>
      ),
    },
    {
      key: "points",
      header: "Points then",
      card: "badge",
      cell: (decision) => (
        <span className="whitespace-nowrap">
          <PointsBadge current={decision.pointsAtDecision} />
          {decision.redLineAtDecision !== null ? (
            <span className="ml-1 text-xs text-muted-foreground">
              · line {decision.redLineAtDecision}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "decided",
      header: "Decided",
      card: "meta",
      className: "text-muted-foreground",
      cell: (decision) => (
        <>
          {formatDate(decision.decidedAt)} · {decision.decidedBy.name}
        </>
      ),
    },
    {
      key: "notes",
      header: "Notes",
      card: "detail",
      className: "max-w-xs whitespace-normal text-muted-foreground",
      cell: (decision) => decision.notes ?? "—",
    },
    {
      // What became of the latest text about it (stage 3); texting it later
      // when Parent 1 was not reached, for those who take decisions.
      key: "sms",
      header: "Parent SMS",
      card: "detail",
      cell: (decision) => {
        const latest = decision.smsMessages[0] ?? null;
        const mayText =
          canDecide &&
          canText &&
          (latest === null || (latest.status === SmsStatus.FAILED && canResend));

        return (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {latest ? (
              <SmsStatusBadge status={latest.status} />
            ) : (
              <span className="text-muted-foreground">Not texted</span>
            )}
            {latest && canText && latest.status === SmsStatus.SENT ? (
              <CheckDeliveryButton schoolId={school.id} smsMessageId={latest.id} />
            ) : null}
            {mayText ? (
              <DecisionTextButton
                schoolId={school.id}
                decisionId={decision.id}
                studentName={name}
                hasParent1Phone={hasParent1Phone}
                retry={latest !== null}
              />
            ) : null}
            {latest && canEditSms ? (
              <ViewSmsButton
                schoolId={school.id}
                subject={{ disciplineDecisionId: decision.id }}
                studentName={name}
              />
            ) : null}
          </span>
        );
      },
    },
    ...(canDecide
      ? [
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            card: "actions" as const,
            cell: (decision: StudentDecision) => (
              <ConfirmActionButton
                kind="delete"
                iconOnly
                label={`Delete ${decision.decisionType.name} of ${formatDate(decision.decidedAt)}`}
                title={`Delete this ${decision.decisionType.name} decision?`}
                description={
                  decision.expelledStudent
                    ? `${name} gets back the status they had before it, unless another decision expels them, and goes back into the ${w.class} it took them out of if it has room. The decision is kept on record as deleted.`
                    : "It no longer counts for this student. If they are still below the red line, they need a decision again. The decision is kept on record as deleted."
                }
                confirmLabel="Delete decision"
                success="Decision deleted."
                action={deleteDecisionAction.bind(null, school.id, decision.id)}
              />
            ),
          },
        ]
      : []),
  ];

  // Editing (2026-10-27): the record's recorder, or a manager (above).
  // Every record here is in the current term; the action decides again.
  const canEdit = (record: (typeof records)[number]) =>
    managesDiscipline || record.recordedBy.id === access.user.id;
  // Managers delete a record (2026-11-11); other staff do not.
  const canDelete = managesDiscipline;
  const showActions = canDelete || records.some(canEdit);
  const isoDate = (date: Date) => date.toISOString().slice(0, 10);
  // Kigali's today, not UTC's (DI-33).
  const today = kigaliIsoDate();
  const lastEditableDate = isoDate(term.endDate) < today ? isoDate(term.endDate) : today;

  // The edit dialog's choices: active violations, plus a record's own if it
  // has been retired since (it may stay, as recorded).
  const violationOptions = (record: (typeof records)[number]) =>
    record.violation.isActive
      ? violations
      : [...violations, { ...record.violation, retired: true }];

  type HistoryRecord = (typeof records)[number];

  // One definition for the table and the phone cards (DI-11): on a phone each
  // record is a card with its notes and its Edit / Delete in reach (DI-12).
  const historyColumns: ResponsiveColumn<HistoryRecord>[] = [
    {
      key: "date",
      header: "Date",
      card: "meta",
      className: "whitespace-nowrap",
      cell: (record) => formatDate(record.occurredAt),
    },
    {
      key: "violation",
      header: "Violation",
      card: "title",
      className: "min-w-48 whitespace-normal",
      cell: (record) => (
        <span className="flex flex-wrap items-center gap-2">
          <span>{record.violation.name}</span>
          <Badge variant="outline" className="font-normal">
            {VIOLATION_CATEGORY_LABELS[record.violation.category]}
          </Badge>
          {/* Recorded for their whole class at once (2026-11-12). */}
          {record.classDeductionId ? (
            <Badge variant="secondary" className="font-normal">Whole {w.class}</Badge>
          ) : null}
          {/* Came with a decision (2026-11-28): open, or the one taken. */}
          {record.decisions[0] ? (
            <StatusBadge tone="neutral" icon={Gavel}>
              Decided: {record.decisions[0].decisionType.name}
            </StatusBadge>
          ) : record.proposedDecisionType ? (
            <StatusBadge tone="warning" icon={Gavel}>
              Decision to take: {record.proposedDecisionType.name}
            </StatusBadge>
          ) : null}
        </span>
      ),
    },
    {
      // A record can cost 0 when the recorder lowered it so.
      key: "points",
      header: "Points deducted",
      card: "badge",
      numeric: true,
      cell: (record) => (
        <span
          className={cn(
            "font-semibold tabular-nums",
            record.pointsDeducted > 0 ? "text-danger-strong" : "text-muted-foreground",
          )}
        >
          {record.pointsDeducted > 0 ? `−${record.pointsDeducted}` : "0"}
        </span>
      ),
    },
    {
      key: "recordedBy",
      header: "Recorded by",
      card: "meta",
      className: "text-muted-foreground",
      cell: (record) => (
        <>
          <span className="md:hidden">by </span>
          {record.recordedBy.name}
        </>
      ),
    },
    {
      // Shown on every screen size: its note may be the whole reason (DI-12).
      key: "notes",
      header: "Notes",
      card: "detail",
      className: "max-w-xs whitespace-normal text-muted-foreground",
      cell: (record) => record.notes ?? "—",
    },
    {
      key: "sms",
      header: "Parent SMS",
      card: "detail",
      cell: (record) =>
        // Texting is chosen when recording; this shows what happened to the
        // latest text.
        record.smsMessages[0] ? (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <SmsStatusBadge status={record.smsMessages[0].status} />
            {canText && record.smsMessages[0].status === SmsStatus.SENT ? (
              <CheckDeliveryButton
                schoolId={school.id}
                smsMessageId={record.smsMessages[0].id}
              />
            ) : null}
            {canText && canResend && record.smsMessages[0].status === SmsStatus.FAILED ? (
              <ResendNoticeButton
                schoolId={school.id}
                disciplineRecordId={record.id}
                studentName={name}
                canEditSms={canEditSms}
              />
            ) : null}
            {canEditSms ? (
              <ViewSmsButton
                schoolId={school.id}
                subject={{ disciplineRecordId: record.id }}
                studentName={name}
              />
            ) : null}
          </span>
        ) : (
          <span className="text-muted-foreground">Not texted</span>
        ),
    },
    ...(showActions
      ? [
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            card: "actions" as const,
            cell: (record: HistoryRecord) => (
              <span className="inline-flex flex-wrap items-center gap-2 md:justify-end md:gap-1">
                {/* The edit history is for System Monitors only (2026-11-11). */}
                {isMonitor && record.edits.length > 0 ? (
                  <RecordHistoryDialog
                    recordedBy={record.recordedBy.name}
                    recordedAt={record.createdAt}
                    edits={record.edits.map((edit) => ({
                      ...edit,
                      editedBy: edit.editedBy.name,
                      violationBefore: edit.violationBefore.name,
                      violationAfter: edit.violationAfter.name,
                    }))}
                  />
                ) : null}
                {canEdit(record) ? (
                  <EditRecordDialog
                    label={`Edit ${record.violation.name} on ${formatDate(record.occurredAt)}`}
                    schoolId={school.id}
                    studentName={name}
                    termName={term.name}
                    minDate={isoDate(term.startDate)}
                    maxDate={lastEditableDate}
                    record={{
                      id: record.id,
                      violationId: record.violation.id,
                      pointsDeducted: record.pointsDeducted,
                      occurredAt: isoDate(record.occurredAt),
                      notes: record.notes,
                    }}
                    violations={violationOptions(record)}
                    canTextCorrection={
                      canText && hasParent1Phone && record.smsMessages.length > 0
                    }
                    canEditSms={canEditSms}
                  />
                ) : null}
                {canDelete ? (
                  <ConfirmActionButton
                    kind="delete"
                    iconOnly
                    label={`Delete ${record.violation.name} on ${formatDate(record.occurredAt)}`}
                    title={`Delete this ${record.violation.name} record?`}
                    description={`${
                      record.pointsDeducted > 0
                        ? `Its ${record.pointsDeducted} ${record.pointsDeducted === 1 ? "point comes" : "points come"} back to ${name} at once, and it`
                        : "It cost no points, and it"
                    } leaves the history, reports and Messaging. ${
                      isMonitor
                        ? "It is kept, and you can restore it from Deleted on the System page."
                        : "Only a System Monitor can bring it back."
                    } A text already sent to the parent is not recalled.`}
                    confirmLabel="Delete record"
                    success="Record deleted."
                    action={deleteDisciplineRecordAction.bind(null, school.id, record.id)}
                  />
                ) : null}
              </span>
            ),
          },
        ]
      : []),
  ];

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Discipline", href: `/schools/${school.id}/discipline` },
          ...(currentClass
            ? [
                {
                  label: currentClass.name,
                  href: `/schools/${school.id}/discipline/classes/${currentClass.id}`,
                },
              ]
            : []),
          { label: name },
        ]}
      />

      <PageHeader
        title={name}
        description={`Student ID ${student.studentNumber}${
          currentClass ? ` · ${currentClass.name}` : ""
        }`}
        context={
          <>
            <ContextChip>{term.name}</ContextChip>
            {expelled ? (
              <StatusBadge tone="danger" icon={UserX}>
                Expelled
              </StatusBadge>
            ) : null}
          </>
        }
        actions={
          <>
            {/* The main action first: on a phone it is the first, widest button (DI-14).
                An expelled student gets no new violations (2026-11-28). */}
            {expelled ? null : (
            <RecordViolationDialog
              schoolId={school.id}
              studentId={student.id}
              studentName={name}
              className={currentClass?.name ?? null}
              violations={violations}
              termName={term.name}
              hasParent1Phone={hasParent1Phone}
              canTextGuardian={canText}
              canEditSms={canEditSms}
              canManageViolations={canAddViolations}
              smsBalance={smsBalance}
            />
            )}
            {/* The report for any term that has begun, the current one first. */}
            <DownloadMenu
              pdf={[
                ...reportTerms.filter((reportTerm) => reportTerm.isCurrent),
                ...reportTerms.filter((reportTerm) => !reportTerm.isCurrent),
              ].map((reportTerm) => ({
                href: `/schools/${school.id}/discipline/students/${student.id}/report?term=${encodeURIComponent(reportTerm.id)}`,
                label: reportTerm.name,
                detail: reportTerm.academicYearName,
                isCurrent: reportTerm.isCurrent,
              }))}
              excel={`/schools/${school.id}/discipline/students/${student.id}/export`}
              excelLabel="Excel (current term)"
            />
          </>
        }
      />

      {expelled ? (
        <Callout tone="danger" icon={UserX} title={`${name} is expelled`} role="status">
          <p>
            {expulsion
              ? `By ${expulsion.decisionType.name} on ${formatDate(expulsion.decidedAt)}, decided by ${expulsion.decidedBy.name}. `
              : null}
            No new violations can be recorded, and they cannot be enrolled in {w.aClass}. Their
            history stays.
          </p>
          {canDecide ? (
            <div className="pt-2">
              <UndoExpulsionButton
                schoolId={school.id}
                studentId={student.id}
                studentName={name}
                wording={w}
              />
            </div>
          ) : null}
        </Callout>
      ) : standing === "needs-decision" ? (
        <Callout tone="danger" icon={OctagonAlert} title="Needs a decision" role="status">
          {lineStanding === "needs-decision" ? (
            <>
              <p>
                {name} has {points.current} {points.current === 1 ? "point" : "points"} in{" "}
                {term.name}, under the school&apos;s red line of {redLine}.{" "}
                {lastDecision
                  ? `They have lost more points since the last decision (${lastDecision.decisionType.name}, at ${lastDecision.pointsAtDecision}), so a new one is needed.`
                  : "The school needs to take a decision."}
              </p>
              {takeDecision}
            </>
          ) : null}
          {/* Each violation that came with a decision, still open. */}
          {proposals.length > 0 ? (
            <ul className="space-y-2 pt-1">
              {proposals.map((proposal) => (
                <li
                  key={proposal.recordId}
                  className="flex flex-wrap items-center justify-between gap-2"
                >
                  <span>
                    {proposal.violationName} on {formatDate(proposal.occurredAt)} came with a
                    decision: <span className="font-medium">{proposal.decisionName}</span>.
                  </span>
                  {takeForRecord(proposal)}
                </li>
              ))}
            </ul>
          ) : null}
        </Callout>
      ) : standing === "decided" && lastDecision ? (
        <Callout
          tone="warning"
          icon={Gavel}
          title="Below the red line · decision taken"
          role="status"
        >
          <p>
            {name} has {points.current} {points.current === 1 ? "point" : "points"}, under the red
            line of {redLine}. {lastDecision.decisionType.name} was decided on{" "}
            {formatDate(lastDecision.decidedAt)} at {lastDecision.pointsAtDecision} points. A new
            decision is needed only if they lose more points this term.
          </p>
          {takeDecision}
        </Callout>
      ) : null}

      {/* One card: "32 / 40" with the term, not three (DI-15). */}
      <Card className="gap-3 px-4 sm:px-5">
        <p className="text-sm text-muted-foreground">Points in {term.name}</p>
        <p className={cn("text-4xl font-semibold tabular-nums", pointsTone(points.current))}>
          {points.current}
          <span className="text-xl font-normal text-muted-foreground">
            {" / "}
            {points.startingPoints}
          </span>
        </p>
        <PointsBar current={points.current} redLine={redLine} />
        <p className="text-sm text-muted-foreground">
          {points.deducted > 0 ? (
            <span className="font-medium text-danger-strong">−{points.deducted}</span>
          ) : (
            "Nothing"
          )}{" "}
          deducted · {formatNumber(records.length)}{" "}
          {records.length === 1 ? "violation" : "violations"}. Every student
          starts each term on {DISCIPLINE_STARTING_POINTS}.
          {redLine !== null ? ` The red line is ${redLine}.` : null}
        </p>
      </Card>

      {termHistory.length > 1 ? (
        <Card className="gap-3 px-5">
          <h2 className="text-sm font-semibold">Across terms</h2>
          <p className="text-sm text-muted-foreground">
            Each term is scored independently — a new term starts at{" "}
            {DISCIPLINE_STARTING_POINTS} without altering what came before.
          </p>
          <ul className="grid gap-3 sm:grid-cols-3">
            {termHistory.map((entry) => (
              <li
                key={entry.id}
                className={cn(
                  "rounded-lg px-3 py-2 ring-1",
                  entry.isCurrent
                    ? "bg-primary-soft ring-primary/30"
                    : "bg-card ring-border",
                )}
              >
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  {entry.name}
                  {entry.isCurrent ? (
                    <Badge variant="secondary">Current</Badge>
                  ) : null}
                </p>
                <PointsBadge current={entry.points.current} />
                {isBelowRedLine(entry.points.current, redLine) ? (
                  <RedLineBadge className="mt-1" />
                ) : null}
                <p className="text-xs text-muted-foreground">
                  {entry.violationCount}{" "}
                  {entry.violationCount === 1 ? "violation" : "violations"}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {decisions.length > 0 ? (
        <section aria-label="Decisions" className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">Decisions</h2>
          <ResponsiveTable
            label={`Decisions taken for ${name}`}
            rows={decisions}
            columns={decisionColumns}
            rowKey={(decision) => decision.id}
            className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
          />
        </section>
      ) : null}

      <section aria-label="Violation history" className="space-y-4">
        <h2 className="text-lg font-semibold tracking-tight">
          Violation history
        </h2>

        {records.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-4 py-8 text-center sm:px-6 sm:py-12">
            <span className="flex size-11 items-center justify-center rounded-full bg-success-soft text-success-strong">
              <ShieldCheck className="size-5" aria-hidden />
            </span>
            <div className="space-y-1">
              <p className="text-base font-medium">No violations recorded this term</p>
              <p className="text-sm text-muted-foreground">
                {points.current} / {points.startingPoints} in {term.name}.
              </p>
            </div>
          </div>
        ) : (
          <ResponsiveTable
            label={`Violations recorded for ${name} in ${term.name}`}
            rows={records}
            columns={historyColumns}
            rowKey={(record) => record.id}
            className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
          />
        )}
      </section>

      {currentClass ? (
        <p className="text-sm text-muted-foreground">
          <ShieldAlert className="mr-1 inline size-4 align-text-bottom" aria-hidden />
          Back to{" "}
          <Link
            href={`/schools/${school.id}/discipline/classes/${currentClass.id}`}
            className="text-primary hover:underline"
          >
            {currentClass.name}
          </Link>
          .
        </p>
      ) : null}
    </main>
  );
}
