import { CheckDeliveryButton } from "@/components/messaging/check-delivery-button";
import { SmsStatusBadge } from "@/components/messaging/sms-status-badge";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { formatDateTime } from "@/lib/format";
import { SmsStatus } from "@/lib/generated/prisma/enums";
import type { BroadcastRecipient } from "@/lib/queries/messaging";
import { cn } from "@/lib/utils";

function detailOf(recipient: BroadcastRecipient) {
  const { latest } = recipient;

  switch (latest.status) {
    case SmsStatus.DELIVERED:
      return latest.deliveredAt ? `Delivered ${formatDateTime(latest.deliveredAt)}` : null;
    case SmsStatus.SENT:
      return latest.providerStatus
        ? `Provider: ${latest.providerStatus}`
        : latest.sentAt
          ? `Accepted ${formatDateTime(latest.sentAt)}`
          : null;
    case SmsStatus.PENDING:
      return "Not known yet whether it went out.";
    case SmsStatus.FAILED:
      return latest.failureReason ?? "No reason given.";
  }
}

/**
 * One row per number texted, showing its latest attempt. The student named is
 * the one whose record supplied the number; siblings sharing it were covered
 * by the same message.
 *
 * On a phone a card per parent: Parent 1, the status on the right, student ·
 * number, the reason when it failed, and Check delivery (MS-21). On desktop
 * the status comes before the number, so it and its reason are never off to
 * the side.
 */
export function BroadcastRecipients({
  schoolId,
  recipients,
}: {
  schoolId: string;
  recipients: BroadcastRecipient[];
}) {
  const columns: ResponsiveColumn<BroadcastRecipient>[] = [
    {
      key: "parent",
      header: "Parent 1",
      card: "title",
      className: "whitespace-normal",
      cell: (recipient) => recipient.student.parent1Name ?? "Parent 1",
    },
    {
      key: "status",
      header: "Status",
      card: "badge",
      cell: (recipient) => (
        <span className="inline-flex flex-col items-end gap-1 md:items-start">
          <SmsStatusBadge status={recipient.latest.status} />
          {recipient.attempts > 1 ? (
            <span className="text-xs text-muted-foreground">{recipient.attempts} attempts</span>
          ) : null}
        </span>
      ),
    },
    {
      key: "detail",
      header: "Detail",
      card: "detail",
      cardLabel: "Detail",
      className: "max-w-xs whitespace-normal",
      cell: (recipient) => (
        <span
          className={cn(
            "text-sm",
            recipient.latest.status === SmsStatus.FAILED
              ? "text-danger-strong"
              : "text-muted-foreground",
          )}
        >
          {detailOf(recipient) ?? "—"}
        </span>
      ),
    },
    {
      key: "student",
      header: "Student",
      card: "meta",
      className: "whitespace-normal",
      cell: (recipient) => (
        <>
          <span className="font-medium text-foreground md:block">{recipient.student.name}</span>{" "}
          <span className="font-mono text-xs text-muted-foreground">
            {recipient.student.studentNumber}
          </span>
        </>
      ),
    },
    {
      key: "number",
      header: "Number",
      card: "meta",
      className: "font-mono text-xs",
      cell: (recipient) => recipient.to,
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      card: "actions",
      cell: (recipient) =>
        recipient.latest.status === SmsStatus.SENT && recipient.latest.providerMessageId ? (
          <CheckDeliveryButton
            schoolId={schoolId}
            smsMessageId={recipient.latest.id}
            to={recipient.student.parent1Name ?? recipient.to}
          />
        ) : null,
    },
  ];

  return (
    <ResponsiveTable
      label="Parents texted"
      rows={recipients}
      columns={columns}
      rowKey={(recipient) => recipient.to}
      className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
    />
  );
}
