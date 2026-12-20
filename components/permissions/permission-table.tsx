import { Printer } from "lucide-react";
import Link from "next/link";

import { CheckDeliveryButton } from "@/components/messaging/check-delivery-button";
import { SmsStatusBadge } from "@/components/messaging/sms-status-badge";
import { ViewSmsButton } from "@/components/messaging/view-sms-button";
import { MarkReturnedButton } from "@/components/permissions/mark-returned-button";
import { PermissionStatusBadge } from "@/components/permissions/permission-status-badge";
import { TextParentButton } from "@/components/permissions/text-parent-button";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatKigaliDate, formatKigaliTime } from "@/lib/format";
import { SmsStatus } from "@/lib/generated/prisma/enums";
import {
  canTextParentLater,
  permissionSlipHref,
  permissionStatus,
  returnedLate,
  toKigaliDateTimeInput,
} from "@/lib/permissions";
import type { PermissionList } from "@/lib/queries/permissions";
import { cn } from "@/lib/utils";

/** "14:32" on the day itself, the full date and time otherwise (PM-07). */
function when(value: Date, now: Date) {
  const sameDay =
    toKigaliDateTimeInput(value).slice(0, 10) === toKigaliDateTimeInput(now).slice(0, 10);

  return sameDay ? formatKigaliTime(value) : formatDateTime(value);
}

/**
 * The permissions log: one row per permission, newest first.
 *
 * Status is worked out here from the same rule the filter uses
 * (`permissionStatus`), against one `now` handed in by the page, so a row's
 * badge always agrees with the filter it was listed under.
 */
export function PermissionTable({
  list,
  schoolId,
  basePath,
  params,
  now,
  canText,
  canResend,
  canEditSms,
}: {
  list: PermissionList;
  schoolId: string;
  basePath: string;
  params: Record<string, string | undefined>;
  now: Date;
  /**
   * False when Messaging is switched off: past texts show, without delivery
   * checks or a way to text again.
   */
  canText: boolean;
  /**
   * False while resending is paused for this user (`canResendSms`): a failed
   * text cannot be sent again, but a permission never texted still can be.
   */
  canResend: boolean;
  /** Administrators and monitors: see and edit a text first, and read every text sent. */
  canEditSms: boolean;
}) {
  const { permissions, page, pageCount, total, perPage } = list;
  const from = (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, total);

  type Row = (typeof permissions)[number];

  // One definition for the table and the phone cards (PM-01): on a phone each
  // permission is a card with Mark returned on it, no sideways scrolling.
  const columns: ResponsiveColumn<Row>[] = [
    {
      key: "student",
      header: "Student",
      card: "title",
      className: "min-w-40 whitespace-normal",
      cell: (permission) => (
        <>
          {permission.student.name}
          {/* Desktop: the ID under the name, saving a column. */}
          <span className="hidden font-mono text-xs font-normal text-muted-foreground md:block">
            {permission.student.studentNumber}
          </span>
        </>
      ),
    },
    {
      // Phone cards only; desktop shows it under the name.
      key: "studentNumber",
      header: "Student ID",
      card: "meta",
      className: "md:hidden",
      headClassName: "md:hidden",
      cell: (permission) => (
        <span className="font-mono text-xs">{permission.student.studentNumber}</span>
      ),
    },
    {
      key: "destination",
      header: "Going to",
      card: "meta",
      className: "max-w-48 min-w-32 whitespace-normal",
      cell: (permission) => permission.destination,
    },
    {
      key: "leaves",
      header: "Leaves",
      card: "meta",
      className: "min-w-28 whitespace-normal",
      cell: (permission) => (
        <>
          <span className="md:hidden">Leaves </span>
          {when(permission.departsAt, now)}
        </>
      ),
    },
    {
      key: "returnsBy",
      header: "Back by",
      card: "meta",
      className: "min-w-28 whitespace-normal",
      cell: (permission) => (
        <span
          className={cn(
            permissionStatus(permission, now) === "overdue" && "font-medium text-danger-strong",
          )}
        >
          <span className="md:hidden">Back by </span>
          {when(permission.returnsBy, now)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      card: "badge",
      cell: (permission) => (
        <span className="inline-flex flex-col items-end gap-1 md:items-start">
          <PermissionStatusBadge
            status={permissionStatus(permission, now)}
            late={returnedLate(permission)}
          />
          {/* Under the badge on desktop; on a phone it joins the meta line. */}
          {permission.returnedAt ? (
            <span className="hidden text-xs whitespace-nowrap text-muted-foreground md:block">
              {when(permission.returnedAt, now)}
              {permission.returnRecordedBy ? ` · ${permission.returnRecordedBy}` : ""}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      // Phone cards only: the badge column has no room for it there.
      key: "returned",
      header: "Returned",
      card: "meta",
      className: "md:hidden",
      headClassName: "md:hidden",
      cell: (permission) =>
        permission.returnedAt
          ? `Returned ${when(permission.returnedAt, now)}${
              permission.returnRecordedBy ? ` · by ${permission.returnRecordedBy}` : ""
            }`
          : null,
    },
    {
      // Right after Status, so Mark returned is in view on any desktop width.
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      card: "actions",
      cell: (permission) => {
        const status = permissionStatus(permission, now);

        return (
          // Mark returned is always a visible button, never in a menu
          // (permissions.md), and first.
          <div className="flex flex-wrap items-center gap-2 md:flex-nowrap md:justify-end">
            {status === "out" || status === "overdue" ? (
              <MarkReturnedButton
                schoolId={schoolId}
                permissionId={permission.id}
                studentName={permission.student.name}
              />
            ) : null}
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={
                <a
                  href={permissionSlipHref(schoolId, permission.id)}
                  target="_blank"
                  rel="noopener"
                  aria-label={`Permission slip for ${permission.student.name}`}
                />
              }
            >
              <Printer /> Slip
            </Button>
          </div>
        );
      },
    },
    {
      key: "reason",
      header: "Reason",
      card: "detail",
      className: "max-w-64 min-w-40 whitespace-normal text-muted-foreground",
      cell: (permission) => permission.reason,
    },
    {
      key: "grantedBy",
      header: "Granted by",
      card: "detail",
      className: "whitespace-normal",
      cell: (permission) => (
        <>
          {permission.grantedBy}
          <span className="block text-xs text-muted-foreground">
            {formatKigaliDate(permission.createdAt)}
          </span>
        </>
      ),
    },
    {
      // Its own column now, not tucked under "Granted by" (PM-07).
      key: "sms",
      header: "Parent SMS",
      card: "detail",
      cell: (permission) => {
        const notice = permission.guardianNotice;
        const offerText =
          canText &&
          canTextParentLater(notice?.status ?? null) &&
          (canResend || notice === null);

        return (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {notice ? (
              <>
                <SmsStatusBadge status={notice.status} />
                {canText && notice.status === SmsStatus.SENT ? (
                  <CheckDeliveryButton schoolId={schoolId} smsMessageId={notice.id} />
                ) : null}
                {canEditSms ? (
                  <ViewSmsButton
                    schoolId={schoolId}
                    subject={{ permissionId: permission.id }}
                    studentName={permission.student.name}
                  />
                ) : null}
              </>
            ) : offerText ? null : (
              <span className="text-muted-foreground">Not texted</span>
            )}
            {offerText ? (
              <TextParentButton
                schoolId={schoolId}
                permissionId={permission.id}
                studentName={permission.student.name}
                hasParent1Phone={permission.student.hasParent1Phone}
                retry={notice !== null}
                canEditSms={canEditSms}
              />
            ) : null}
          </span>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      <ResponsiveTable
        label="Permissions"
        rows={permissions}
        columns={columns}
        rowKey={(permission) => permission.id}
        rowHref={(permission) => `/schools/${schoolId}/students/${permission.student.id}`}
        className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
      />

      {total > 0 ? (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            Showing <span className="font-medium text-foreground">{from}</span>–
            <span className="font-medium text-foreground">{to}</span> of{" "}
            <span className="font-medium text-foreground">{total}</span>
          </p>

          {pageCount > 1 ? (
            <nav aria-label="Pagination" className="flex items-center gap-2">
              <PageLink
                href={withParams(basePath, params, { page: String(page - 1) })}
                disabled={page <= 1}
                label="Previous"
              />
              <span className="text-sm text-muted-foreground tabular-nums">
                Page {page} of {pageCount}
              </span>
              <PageLink
                href={withParams(basePath, params, { page: String(page + 1) })}
                disabled={page >= pageCount}
                label="Next"
              />
            </nav>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Builds a URL that keeps the current filters and changes only what is passed. */
export function withParams(
  base: string,
  current: Record<string, string | undefined>,
  changes: Record<string, string | undefined>,
) {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries({ ...current, ...changes })) {
    if (value) {
      params.set(key, value);
    }
  }

  const query = params.toString();

  return query ? `${base}?${query}` : base;
}

function PageLink({
  href,
  disabled,
  label,
}: {
  href: string;
  disabled: boolean;
  label: string;
}) {
  const classes =
    "inline-flex h-9 items-center rounded-lg border border-input px-3 text-sm font-medium transition-colors outline-none pointer-coarse:h-11 pointer-coarse:px-4 focus-visible:ring-2 focus-visible:ring-ring";

  if (disabled) {
    return (
      <span
        aria-disabled="true"
        className={cn(classes, "cursor-not-allowed text-muted-foreground opacity-50")}
      >
        {label}
      </span>
    );
  }

  return (
    <Link href={href} className={cn(classes, "hover:bg-secondary")}>
      {label}
    </Link>
  );
}
