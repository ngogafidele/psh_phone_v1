import { ResendNoticeButton } from "@/components/messaging/resend-notice-button";
import { ViewSmsButton } from "@/components/messaging/view-sms-button";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { formatDate, formatDateTime } from "@/lib/format";
import { normaliseRwandanPhone } from "@/lib/messaging/provider";
import type { FailedDisciplineNotice } from "@/lib/queries/messaging";

/**
 * Discipline texts whose last attempt failed, newest first, each with Text
 * again. The provider's reason is shown as it gave it, on every screen size
 * (MS-05); on a phone each text is a card.
 */
export function FailedNotices({
  schoolId,
  notices,
  canResend,
}: {
  schoolId: string;
  notices: FailedDisciplineNotice[];
  /** False while resending is paused for this user (`canResendSms`). */
  canResend: boolean;
}) {
  const columns: ResponsiveColumn<FailedDisciplineNotice>[] = [
    {
      key: "student",
      header: "Student",
      card: "title",
      className: "whitespace-normal",
      cell: (notice) => (
        <>
          {notice.record.student.name}
          <span className="block text-xs font-normal text-muted-foreground">
            {notice.record.student.studentNumber}
          </span>
        </>
      ),
    },
    {
      key: "violation",
      header: "Violation",
      card: "meta",
      cell: (notice) => `${notice.record.violation}, ${formatDate(notice.record.occurredAt)}`,
    },
    {
      key: "to",
      header: "Texted to",
      card: "detail",
      className: "whitespace-nowrap",
      cell: (notice) => {
        const { student } = notice.record;
        const now = student.parent1Phone ? normaliseRwandanPhone(student.parent1Phone) : null;

        return (
          <>
            <span className="tabular-nums">{notice.toPhone}</span>
            <span className="block text-xs text-muted-foreground">
              {formatDateTime(notice.createdAt)}
            </span>
            {/* A resend goes to the number on the record now. */}
            {now !== notice.toPhone ? (
              <span className="block text-xs text-warning-strong">
                {now ? `Now ${now}` : "No number to text now"}
              </span>
            ) : null}
          </>
        );
      },
    },
    {
      key: "reason",
      header: "Why it failed",
      card: "detail",
      className: "max-w-xs whitespace-normal",
      cell: (notice) => (
        <span className="text-sm break-words text-danger-strong">
          {notice.failureReason ?? "No reason given."}
        </span>
      ),
    },
    {
      key: "actions",
      header: <span className="sr-only">Send again</span>,
      card: "actions",
      cell: (notice) => (
        // Messaging is for administrators and monitors only.
        <span className="inline-flex flex-wrap items-center gap-2 md:justify-end">
          <ViewSmsButton
            schoolId={schoolId}
            subject={{ disciplineRecordId: notice.record.id }}
            studentName={notice.record.student.name}
          />
          {canResend ? (
            <ResendNoticeButton
              schoolId={schoolId}
              disciplineRecordId={notice.record.id}
              studentName={notice.record.student.name}
              canEditSms
            />
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <ResponsiveTable
      label="Failed discipline texts"
      rows={notices}
      columns={columns}
      rowKey={(notice) => notice.id}
      rowHref={(notice) => `/schools/${schoolId}/discipline/students/${notice.record.student.id}`}
      className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
    />
  );
}
