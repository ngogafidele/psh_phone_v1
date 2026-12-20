import { ArrowRight, OctagonAlert, ShieldAlert, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import {
  DecisionStandingBadge,
  PointsBadge,
  PointsBar,
} from "@/components/discipline/points-badge";
import { pointsTone } from "@/components/discipline/points-badge";
import { TermSwitcher } from "@/components/discipline/term-switcher";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { ContextChip, PageHeader } from "@/components/layout/page-header";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { requireSchoolAccess } from "@/lib/authz";
import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";
import { formatNumber } from "@/lib/format";
import {
  decisionReasons,
  getDisciplineDashboard,
  type BelowRedLineStudent,
} from "@/lib/queries/discipline";
import { listTermsForSchool } from "@/lib/queries/academic";
import { SchoolRole } from "@/lib/generated/prisma/enums";
import { wordingFor } from "@/lib/wording";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Discipline",
};

/**
 * How many of the students below the red line the dashboard lists: the
 * lowest, so the classes stay in reach. The classes and the download hold
 * the rest.
 */
const BELOW_RED_LINE_SHOWN = 10;

export default async function DisciplinePage(
  props: PageProps<"/schools/[schoolId]/discipline">,
) {
  const { schoolId } = await props.params;
  const { school, role } = await requireSchoolAccess(schoolId);
  const w = wordingFor(school);

  const [dashboard, terms] = await Promise.all([
    getDisciplineDashboard(school.id),
    listTermsForSchool(school.id),
  ]);

  // Moving the school on to a new term is administrative.
  const canChangeTerm = role !== SchoolRole.STAFF;

  // Students under the red line this term (2026-11-28), lowest first.
  const belowColumns: ResponsiveColumn<BelowRedLineStudent>[] = [
    {
      key: "name",
      header: "Name",
      card: "title",
      className: "min-w-40 whitespace-normal",
      cell: (student) => student.name,
    },
    {
      key: "studentNumber",
      header: "Student ID",
      card: "meta",
      cell: (student) => <span className="font-mono text-xs">{student.studentNumber}</span>,
    },
    {
      key: "class",
      header: w.Class,
      card: "meta",
      cell: (student) => student.className,
    },
    {
      key: "points",
      header: "Points",
      card: "badge",
      cell: (student) => <PointsBadge current={student.current} className="text-sm" />,
    },
    {
      key: "standing",
      header: "Decision",
      card: "detail",
      cell: (student) => <DecisionStandingBadge standing={student.standing} />,
    },
    {
      // Below the red line, a violation that came with a decision, or both.
      key: "why",
      header: "Why",
      card: "detail",
      className: "whitespace-normal text-muted-foreground",
      cell: (student) => decisionReasons(student).join(" · "),
    },
  ];

  // Of the students below the red line, those still waiting (2026-11-28).
  const needsDecision = dashboard.belowRedLine.filter(
    (student) => student.standing === "needs-decision",
  ).length;

  return (
    <main id="main" tabIndex={-1} className="space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Discipline" },
        ]}
      />

      <PageHeader
        title="Discipline"
        description={
          dashboard.termName
            ? `Every student starts ${dashboard.termName} on ${DISCIPLINE_STARTING_POINTS} points. Scores are derived from recorded violations.`
            : "No term is currently set for this school."
        }
        // The term, for everyone; administrators change it with the switcher (DI-04).
        context={
          dashboard.termName ? (
            <>
              <ContextChip>{dashboard.termName}</ContextChip>
              {dashboard.redLine !== null ? (
                <ContextChip>Red line: {dashboard.redLine}</ContextChip>
              ) : null}
            </>
          ) : undefined
        }
        actions={
          <>
            {canChangeTerm ? (
              <TermSwitcher
                schoolId={school.id}
                terms={terms}
                currentTermName={dashboard.termName}
              />
            ) : null}
            <Button
              variant="outline"
              // The rendered element is an <a>, not a <button>: Base UI needs
              // telling, or it warns that native button semantics are lost.
              nativeButton={false}
              render={
                <Link href={`/schools/${school.id}/discipline/violations`} />
              }
            >
              <ShieldAlert /> Manage violations
            </Button>
            <DownloadMenu
              pdf={`/schools/${school.id}/discipline/export?format=pdf`}
              excel={`/schools/${school.id}/discipline/export`}
            />
          </>
        }
      />

      <StatGrid>
        <StatCard
          label="Total Students"
          value={formatNumber(dashboard.totalStudents)}
          Icon={Users}
          tone="primary"
        />
        <StatCard
          label="Average Discipline Points"
          value={
            dashboard.averagePoints === null
              ? "—"
              : `${dashboard.averagePoints} / ${DISCIPLINE_STARTING_POINTS}`
          }
          hint={dashboard.termName ?? undefined}
        />
        <StatCard
          label="Total Violations"
          value={formatNumber(dashboard.totalViolations)}
          hint="Recorded this term"
          Icon={ShieldAlert}
        />
        <StatCard
          label="Students with Deductions"
          value={formatNumber(dashboard.studentsWithDeductions)}
          tone={dashboard.studentsWithDeductions > 0 ? "warning" : "success"}
        />
      </StatGrid>

      {/* Shown with a red line, or whenever a violation's decision is open
          (2026-11-28): a school may use one without the other. */}
      {(dashboard.redLine !== null || dashboard.belowRedLine.length > 0) && dashboard.termName ? (
        <section aria-labelledby="below-red-line" className="space-y-3">
          <h2
            id="below-red-line"
            className="flex items-center gap-2 text-lg font-semibold tracking-tight"
          >
            <OctagonAlert className="size-5 text-danger-strong" aria-hidden />
            Needs a decision
            <span className="text-base font-normal text-muted-foreground tabular-nums">
              ({formatNumber(needsDecision)})
            </span>
          </h2>
          {dashboard.belowRedLine.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No student needs a decision in {dashboard.termName}
              {dashboard.redLine !== null
                ? `: nobody is under the red line of ${dashboard.redLine} points`
                : ""}
              .
            </p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {dashboard.redLine !== null
                  ? `Under ${dashboard.redLine} points in ${dashboard.termName}, or with a violation that came with a decision. `
                  : `Students with a violation in ${dashboard.termName} that came with a decision. `}
                {needsDecision === 0
                  ? "Every one of them has a decision."
                  : `${formatNumber(needsDecision)} ${
                      needsDecision === 1 ? "needs" : "need"
                    } a decision, listed first.`}
              </p>
              <ResponsiveTable
                label={`Students needing a decision in ${dashboard.termName}`}
                rows={dashboard.belowRedLine.slice(0, BELOW_RED_LINE_SHOWN)}
                columns={belowColumns}
                rowKey={(student) => student.id}
                rowHref={(student) => `/schools/${school.id}/discipline/students/${student.id}`}
                className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
              />
              {dashboard.belowRedLine.length > BELOW_RED_LINE_SHOWN ? (
                <p className="text-sm text-muted-foreground">
                  {BELOW_RED_LINE_SHOWN} are shown, those needing a decision first, and{" "}
                  {formatNumber(dashboard.belowRedLine.length - BELOW_RED_LINE_SHOWN)} more are
                  listed in the Download. Each {w.class} below says how many of its students need
                  a decision.
                </p>
              ) : null}
            </>
          )}
        </section>
      ) : null}

      <section aria-label={w.Classes} className="space-y-4">
        <h2 className="text-lg font-semibold tracking-tight">{w.Classes}</h2>

        {dashboard.classes.length === 0 ? (
          <EmptyState
            title={`No ${w.classes} yet`}
            description={`Create a physical ${w.class} under Students before recording discipline.`}
            Icon={Users}
            action={
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={`/schools/${school.id}/students`} />}
              >
                Go to students
              </Button>
            }
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {dashboard.classes.map((entry) => (
              <li key={entry.id} className="flex">
                <Link
                  href={`/schools/${school.id}/discipline/classes/${entry.id}`}
                  className="group/class flex w-full flex-col gap-4 rounded-xl bg-card p-5 ring-1 ring-border transition-all outline-none hover:ring-2 hover:ring-primary/40 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <h3 className="truncate text-base font-semibold tracking-tight">
                        {entry.name}
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        {entry.level}
                        {dashboard.termName ? ` · ${dashboard.termName}` : ""}
                      </p>
                    </div>
                    <ArrowRight
                      aria-hidden
                      className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover/class:translate-x-0.5 group-hover/class:text-primary"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="text-muted-foreground">
                        Average points
                      </span>
                      <span
                        className={cn(
                          "font-semibold tabular-nums",
                          entry.averagePoints === null
                            ? "text-muted-foreground"
                            : pointsTone(entry.averagePoints),
                        )}
                      >
                        {entry.averagePoints === null
                          ? "—"
                          : `${entry.averagePoints} / ${DISCIPLINE_STARTING_POINTS}`}
                      </span>
                    </div>
                    <PointsBar current={entry.averagePoints ?? 0} />
                  </div>

                  {entry.needsDecision > 0 ? (
                    <p className="flex items-center gap-1.5 text-sm text-danger-strong">
                      <OctagonAlert className="size-4" aria-hidden />
                      <span>
                        <span className="font-medium tabular-nums">
                          {formatNumber(entry.needsDecision)}
                        </span>{" "}
                        {entry.needsDecision === 1 ? "needs" : "need"} a decision
                      </span>
                    </p>
                  ) : entry.belowRedLine > 0 ? (
                    <p className="flex items-center gap-1.5 text-sm text-warning-strong">
                      <OctagonAlert className="size-4" aria-hidden />
                      <span>
                        <span className="font-medium tabular-nums">
                          {formatNumber(entry.belowRedLine)}
                        </span>{" "}
                        below the red line, all decided
                      </span>
                    </p>
                  ) : null}

                  <div className="mt-auto flex items-center justify-between border-t border-border pt-3 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <Users className="size-4" aria-hidden />
                      <span className="font-medium text-foreground tabular-nums">
                        {formatNumber(entry.studentCount)}
                      </span>
                      {entry.studentCount === 1 ? "student" : "students"}
                    </span>
                    {entry.studentsWithDeductions > 0 ? (
                      <span className="text-warning-strong">
                        <span className="font-medium tabular-nums">
                          {formatNumber(entry.studentsWithDeductions)}
                        </span>{" "}
                        with deductions
                      </span>
                    ) : (
                      <span className="text-success-strong">All clear</span>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
