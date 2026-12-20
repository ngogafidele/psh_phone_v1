import { AlarmClock, CalendarClock, CircleCheck, DoorOpen, LogOut, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { GrantPermissionDialog } from "@/components/permissions/grant-permission-dialog";
import {
  PermissionTable,
  withParams,
} from "@/components/permissions/permission-table";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { canUseFeature, requireSchoolAccess } from "@/lib/authz";
import { getFeature } from "@/lib/features";
import { formatNumber } from "@/lib/format";
import { canResendSms } from "@/lib/messaging/resend-policy";
import {
  PERMISSION_STATUS_LABELS,
  PERMISSION_STATUSES,
  type PermissionStatus,
} from "@/lib/permissions";
import { getWallet } from "@/lib/queries/messaging";
import {
  getPermissionSummary,
  listPermissions,
} from "@/lib/queries/permissions";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: getFeature("permissions").name,
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function PermissionsPage(
  props: PageProps<"/schools/[schoolId]/permissions">,
) {
  const { schoolId } = await props.params;
  const searchParams = await props.searchParams;
  const access = await requireSchoolAccess(schoolId);
  const { school } = access;
  // Messaging switched off for the school means no guardian texts from here.
  const canText = await canUseFeature(access, "messaging");
  // Resending is paused for school users while Pindo sends (`canResendSms`).
  const canResend = await canResendSms(access.role === "SYSTEM_MONITOR");
  // Seeing and editing a text before it goes, and reading every text sent
  // (2026-10-30): administrators and monitors; the actions decide again.
  const canEditSms = access.role !== "STAFF";

  const rawStatus = first(searchParams.status);
  const status = PERMISSION_STATUSES.includes(rawStatus as PermissionStatus)
    ? (rawStatus as PermissionStatus)
    : undefined;
  const page = Number(first(searchParams.page) ?? "1");

  // One clock for the whole render, so the counts, the filter and every
  // row's badge are measured against the same moment.
  const now = new Date();

  const [list, summary, smsBalance] = await Promise.all([
    listPermissions(
      school.id,
      { status, page: Number.isFinite(page) ? page : 1 },
      now,
    ),
    getPermissionSummary(school.id, now),
    // Shown beside "Text Parent 1" in the grant dialog (PM-17).
    canText ? getWallet(school.id).then((wallet) => wallet.balance) : null,
  ]);

  const basePath = `/schools/${school.id}/permissions`;

  const grantDialog = (
    <GrantPermissionDialog
      schoolId={school.id}
      canTextGuardian={canText}
      canEditSms={canEditSms}
      smsBalance={smsBalance}
    />
  );

  // permissions.md, States: an empty filter says what it means.
  const emptyFilter: Record<PermissionStatus, { title: string; description: string }> = {
    out: { title: "No students are out right now.", description: "Everyone given permission has either come back or not left yet." },
    overdue: { title: "No one is overdue.", description: "Every student who is out is still within their time." },
    upcoming: { title: "No permissions are waiting to start.", description: "Permissions granted for later appear here until the student leaves." },
    returned: { title: "No returns recorded yet.", description: "Students show here once someone marks them returned." },
  };

  const filters: { label: string; status?: PermissionStatus; count: number }[] =
    [
      { label: "All", count: summary.all },
      ...(["out", "overdue", "upcoming", "returned"] as const).map((key) => ({
        label: PERMISSION_STATUS_LABELS[key],
        status: key,
        count: summary[key],
      })),
    ];

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Permissions" },
        ]}
      />

      <PageHeader
        title="Permissions"
        description="Students given permission to leave the school, and whether they are back."
        actions={
          <>
            {/* The main action first: on a phone it is the first, widest button (PM-06). */}
            {grantDialog}
            {/* The list as filtered; every member, as the page is. */}
            {list.total > 0 ? (
              <DownloadMenu
                pdf={withParams(`${basePath}/export`, {}, { status, format: "pdf" })}
                excel={withParams(`${basePath}/export`, {}, { status })}
              />
            ) : null}
          </>
        }
      />

      <StatGrid>
        <StatCard
          label="Out now"
          value={formatNumber(summary.out)}
          hint="Left and not yet due back"
          href={withParams(basePath, {}, { status: "out" })}
          Icon={LogOut}
          tone="warning"
        />
        <StatCard
          label="Overdue"
          value={formatNumber(summary.overdue)}
          hint="Past their return time"
          href={withParams(basePath, {}, { status: "overdue" })}
          Icon={AlarmClock}
          tone={summary.overdue > 0 ? "danger" : "success"}
        />
        <StatCard
          label="Not left yet"
          value={formatNumber(summary.upcoming)}
          hint="Granted for later"
          href={withParams(basePath, {}, { status: "upcoming" })}
          Icon={CalendarClock}
          tone="info"
        />
        <StatCard
          label="Granted today"
          value={formatNumber(summary.grantedToday)}
          Icon={DoorOpen}
          tone="primary"
        />
      </StatGrid>

      {summary.all > 0 ? (
        <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
          {filters.map((filter) => {
            const active = filter.status === status;

            return (
              <Link
                key={filter.label}
                href={withParams(basePath, {}, { status: filter.status })}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors outline-none pointer-coarse:h-11 pointer-coarse:px-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input hover:bg-secondary",
                )}
              >
                {filter.label}
                <span
                  className={cn(
                    "tabular-nums",
                    active ? "font-semibold" : "text-muted-foreground",
                  )}
                >
                  {formatNumber(filter.count)}
                </span>
              </Link>
            );
          })}
        </nav>
      ) : null}

      {list.total === 0 ? (
        status ? (
          <EmptyState
            title={emptyFilter[status].title}
            description={emptyFilter[status].description}
            Icon={status === "overdue" ? CircleCheck : DoorOpen}
            action={
              <Button variant="outline" nativeButton={false} render={<Link href={basePath} />}>
                <X /> Show all
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="No permissions granted yet"
            description="When a student is allowed to leave the school, record it here so everyone knows where they are and when they are due back."
            Icon={DoorOpen}
            action={grantDialog}
          />
        )
      ) : (
        <PermissionTable
          list={list}
          schoolId={school.id}
          basePath={basePath}
          params={{ status }}
          now={now}
          canText={canText}
          canResend={canResend}
          canEditSms={canEditSms}
        />
      )}
    </main>
  );
}
