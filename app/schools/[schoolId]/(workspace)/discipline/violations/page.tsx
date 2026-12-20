import { Gavel, OctagonAlert, Pencil, Plus, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";

import { DecisionTypeDialog } from "@/components/discipline/decision-type-dialog";
import { DecisionTypeStatusToggle } from "@/components/discipline/decision-type-status-toggle";
import { RedLineDialog } from "@/components/discipline/red-line-dialog";
import { ViolationDialog } from "@/components/discipline/violation-dialog";
import { ViolationStatusToggle } from "@/components/discipline/violation-status-toggle";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireSchoolAccess } from "@/lib/authz";
import { canManageDiscipline, canManageViolations } from "@/lib/queries/staff";
import { wordingFor } from "@/lib/wording";
import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";
import { formatDate, formatNumber, VIOLATION_CATEGORY_LABELS } from "@/lib/format";
import {
  getDisciplineSettings,
  listDecisionTypes,
  listViolations,
} from "@/lib/queries/discipline";

export const metadata: Metadata = {
  title: "Violations",
};

export default async function ViolationsPage(
  props: PageProps<"/schools/[schoolId]/discipline/violations">,
) {
  const { schoolId } = await props.params;
  const access = await requireSchoolAccess(schoolId);
  const { school } = access;
  const w = wordingFor(school);

  const [violations, settings, decisionTypes] = await Promise.all([
    listViolations(school.id),
    getDisciplineSettings(school.id),
    listDecisionTypes(school.id),
  ]);
  // The red line and the decisions: administrators, monitors and Discipline
  // managers (2026-12-16).
  const canManage = await canManageDiscipline(access);
  // The violations themselves: also a matron or patron (2026-12-10).
  const canManageList = await canManageViolations(access);
  const basePath = `/schools/${school.id}/discipline/violations`;

  // For "Comes with a decision": the offered ones, plus a retired one a
  // violation still carries, so editing it does not drop it unseen.
  const offeredDecisions = decisionTypes
    .filter((decision) => decision.isActive)
    .map(({ id, name, expelsStudent }) => ({ id, name, expelsStudent }));
  const decisionsFor = (violation?: { decisionType: { id: string; name: string } | null }) =>
    violation?.decisionType && !offeredDecisions.some((d) => d.id === violation.decisionType!.id)
      ? [
          ...offeredDecisions,
          { id: violation.decisionType.id, name: `${violation.decisionType.name} (retired)`, expelsStudent: false },
        ]
      : offeredDecisions;

  const addButton = (
    <ViolationDialog
      schoolId={school.id}
      decisions={offeredDecisions}
      trigger={
        <Button>
          <Plus /> Add violation
        </Button>
      }
    />
  );

  type DecisionRow = (typeof decisionTypes)[number];

  // The school's decisions below the red line (2026-11-28), as cards on a
  // phone; Edit and Retire for those who manage them, a plain list for staff.
  const decisionColumns: ResponsiveColumn<DecisionRow>[] = [
    {
      key: "name",
      header: "Decision",
      card: "title",
      className: "min-w-40 whitespace-normal",
      cell: (decision) => decision.name,
    },
    {
      key: "effect",
      header: "What it does",
      card: "detail",
      className: "whitespace-normal",
      cell: (decision) =>
        decision.expelsStudent || decision.needsDates ? (
          <span className="flex flex-wrap gap-1.5">
            {decision.expelsStudent ? (
              <StatusBadge tone="danger">Expels the student</StatusBadge>
            ) : null}
            {decision.needsDates ? <StatusBadge tone="info">Needs dates</StatusBadge> : null}
          </span>
        ) : (
          <span className="text-muted-foreground">Recorded only</span>
        ),
    },
    {
      key: "taken",
      header: "Taken",
      card: "meta",
      numeric: true,
      className: "text-muted-foreground",
      cell: (decision) => (
        <>
          {formatNumber(decision._count.decisions)}
          <span className="md:hidden"> taken</span>
        </>
      ),
    },
    {
      key: "description",
      header: "Description",
      card: "detail",
      className: "max-w-sm whitespace-normal text-muted-foreground",
      cell: (decision) => decision.description ?? "—",
    },
    {
      key: "status",
      header: "Status",
      card: "badge",
      cell: (decision) => (
        <StatusBadge tone={decision.isActive ? "success" : "neutral"}>
          {decision.isActive ? "Active" : "Retired"}
        </StatusBadge>
      ),
    },
    ...(canManage
      ? [
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            card: "actions" as const,
            cell: (decision: DecisionRow) => (
              <div className="flex items-center gap-2 md:justify-end">
                <DecisionTypeDialog
                  schoolId={school.id}
                  wording={w}
                  existing={{
                    id: decision.id,
                    name: decision.name,
                    description: decision.description,
                    expelsStudent: decision.expelsStudent,
                    needsDates: decision.needsDates,
                    isActive: decision.isActive,
                  }}
                  trigger={
                    <Button variant="outline" size="sm" aria-label={`Edit ${decision.name}`}>
                      <Pencil /> Edit
                    </Button>
                  }
                />
                <DecisionTypeStatusToggle
                  schoolId={school.id}
                  decisionTypeId={decision.id}
                  name={decision.name}
                  isActive={decision.isActive}
                />
              </div>
            ),
          },
        ]
      : []),
  ];

  type Row = (typeof violations)[number];

  // Cards on a phone (DI-19): name, category, points and status, with Edit
  // and Retire as labelled buttons for those who manage them. Staff see the
  // same list with no actions.
  const columns: ResponsiveColumn<Row>[] = [
    {
      key: "name",
      header: "Violation",
      card: "title",
      className: "min-w-40 whitespace-normal",
      cell: (violation) => violation.name,
    },
    {
      key: "category",
      header: "Category",
      card: "meta",
      cell: (violation) => VIOLATION_CATEGORY_LABELS[violation.category],
    },
    {
      key: "points",
      header: "Points",
      card: "meta",
      numeric: true,
      cell: (violation) => (
        <span className="font-semibold text-foreground">−{violation.defaultDeduction}</span>
      ),
    },
    {
      key: "recorded",
      header: "Recorded",
      card: "meta",
      numeric: true,
      className: "text-muted-foreground",
      cell: (violation) => (
        <>
          {formatNumber(violation._count.disciplineRecords)}
          <span className="md:hidden"> recorded</span>
        </>
      ),
    },
    {
      // The decision it comes with (2026-11-28), proposed when recorded.
      key: "decision",
      header: "Decision",
      card: "detail",
      className: "whitespace-normal",
      cell: (violation) =>
        violation.decisionType ? (
          <StatusBadge tone="warning">{violation.decisionType.name}</StatusBadge>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "description",
      header: "Description",
      card: "detail",
      className: "max-w-sm whitespace-normal text-muted-foreground",
      cell: (violation) => violation.description ?? "—",
    },
    {
      key: "status",
      header: "Status",
      card: "badge",
      cell: (violation) => (
        // "Retired": the word users already know (DI-20).
        <StatusBadge tone={violation.isActive ? "success" : "neutral"}>
          {violation.isActive ? "Active" : "Retired"}
        </StatusBadge>
      ),
    },
    ...(canManageList
      ? [
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            card: "actions" as const,
            cell: (violation: Row) => (
              <div className="flex items-center gap-2 md:justify-end">
                <ViolationDialog
                  schoolId={school.id}
                  decisions={decisionsFor(violation)}
                  existing={{
                    id: violation.id,
                    name: violation.name,
                    category: violation.category,
                    defaultDeduction: violation.defaultDeduction,
                    description: violation.description,
                    isActive: violation.isActive,
                    decisionTypeId: violation.decisionType?.id ?? null,
                  }}
                  trigger={
                    <Button variant="outline" size="sm" aria-label={`Edit ${violation.name}`}>
                      <Pencil /> Edit
                    </Button>
                  }
                />
                <ViolationStatusToggle
                  schoolId={school.id}
                  violationId={violation.id}
                  violationName={violation.name}
                  isActive={violation.isActive}
                />
              </div>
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
          { label: "Violations" },
        ]}
      />

      <PageHeader
        title="Violations"
        description="The offences this school records, what each one costs, and the school's red line. Editing a violation changes future records only."
        actions={
          <>
            {/* The main action first: on a phone it is the first, widest button. */}
            {canManageList ? addButton : null}
            {/* Every member, staff included (2026-10-27). */}
            {violations.length > 0 ? (
              <DownloadMenu pdf={`${basePath}/download`} excel={`${basePath}/export`} />
            ) : null}
          </>
        }
      />

      {/* The red line (2026-11-28): every member sees it; administrators and
          monitors change it. */}
      <Card className="gap-3 px-4 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
              <OctagonAlert className="size-4 text-danger-strong" aria-hidden />
              Red line
            </h2>
            <p className="text-sm text-muted-foreground">
              The points a student must not go under in a term. A student below
              it needs a decision by the school.
            </p>
          </div>
          {canManage ? <RedLineDialog schoolId={school.id} redLine={settings.redLine} /> : null}
        </div>
        <p className="text-2xl font-semibold tabular-nums">
          {settings.redLine === null ? (
            <span className="text-muted-foreground">Not set</span>
          ) : (
            <>
              {settings.redLine}
              <span className="text-base font-normal text-muted-foreground">
                {" / "}
                {DISCIPLINE_STARTING_POINTS} points
              </span>
            </>
          )}
        </p>
        {canManage && settings.changedBy && settings.changedAt ? (
          <p className="text-xs text-muted-foreground">
            Last changed by {settings.changedBy} on {formatDate(settings.changedAt)}.
          </p>
        ) : null}
      </Card>

      <section aria-labelledby="decisions-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <h2
              id="decisions-heading"
              className="flex items-center gap-2 text-lg font-semibold tracking-tight"
            >
              <Gavel className="size-5 text-muted-foreground" aria-hidden />
              Decisions
            </h2>
            <p className="text-sm text-muted-foreground">
              What the school can decide for a student below the red line.
            </p>
          </div>
          {canManage ? (
            <DecisionTypeDialog
              schoolId={school.id}
              wording={w}
              trigger={
                <Button variant="outline">
                  <Plus /> Add decision
                </Button>
              }
            />
          ) : null}
        </div>

        {decisionTypes.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            {canManage
              ? "No decisions yet. Add the ones your school takes, for example Parents summoned, Suspension (with dates) or Definitive suspension (expels the student)."
              : "No decisions have been set up yet."}
          </p>
        ) : (
          <ResponsiveTable
            label="Decisions"
            rows={decisionTypes}
            columns={decisionColumns}
            rowKey={(decision) => decision.id}
            rowClassName={(decision) => (decision.isActive ? undefined : "text-muted-foreground")}
            className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
          />
        )}
      </section>

      <h2 className="text-lg font-semibold tracking-tight">Violations</h2>

      {violations.length === 0 ? (
        <EmptyState
          title="No violations configured"
          // discipline.md, States: what to do depends on who is looking.
          description={
            canManageList
              ? "Set up your school's violations first: the offences it records and what each one costs."
              : "No violations have been set up yet. Ask an administrator."
          }
          Icon={ShieldAlert}
          action={canManageList ? addButton : undefined}
        />
      ) : (
        <ResponsiveTable
          label="Violations"
          rows={violations}
          columns={columns}
          rowKey={(violation) => violation.id}
          rowClassName={(violation) => (violation.isActive ? undefined : "text-muted-foreground")}
          className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
        />
      )}
    </main>
  );
}
