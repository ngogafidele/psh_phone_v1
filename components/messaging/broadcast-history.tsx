import { SmsStatusBadge } from "@/components/messaging/sms-status-badge";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { formatDateTime, formatNumber } from "@/lib/format";
import { SmsStatus } from "@/lib/generated/prisma/enums";
import type { BroadcastSummary } from "@/lib/queries/messaging";

const ORDER = [
  SmsStatus.PENDING,
  SmsStatus.SENT,
  SmsStatus.DELIVERED,
  SmsStatus.FAILED,
] as const;

/**
 * Newest first. The message text is the link — it is what people recognise.
 * On a phone each message is a card with its outcome counts in view (MS-01).
 */
export function BroadcastHistory({
  broadcasts,
  basePath,
}: {
  broadcasts: BroadcastSummary[];
  basePath: string;
}) {
  const columns: ResponsiveColumn<BroadcastSummary>[] = [
    {
      key: "sent",
      header: "Sent",
      card: "meta",
      headClassName: "w-40",
      className: "whitespace-nowrap text-muted-foreground",
      cell: (broadcast) => formatDateTime(broadcast.createdAt),
    },
    {
      key: "message",
      header: "Message",
      card: "title",
      className: "max-w-md whitespace-normal",
      cell: (broadcast) => <span className="line-clamp-2">{broadcast.body}</span>,
    },
    {
      key: "by",
      header: "By",
      card: "meta",
      className: "whitespace-nowrap",
      cell: (broadcast) => (
        <>
          <span className="md:hidden">by </span>
          {broadcast.requestedBy}
        </>
      ),
    },
    {
      key: "parents",
      header: "Parents",
      card: "meta",
      numeric: true,
      cell: (broadcast) => (
        <>
          {formatNumber(broadcast.recipients)}
          <span className="md:hidden"> {broadcast.recipients === 1 ? "parent" : "parents"}</span>
        </>
      ),
    },
    {
      key: "outcome",
      header: "Outcome",
      card: "detail",
      cell: (broadcast) => (
        <span className="flex flex-wrap gap-1.5">
          {ORDER.filter((status) => broadcast.tally[status] > 0).map((status) => (
            <span key={status} className="inline-flex items-center gap-1 text-sm">
              <SmsStatusBadge status={status} />
              <span className="tabular-nums">{formatNumber(broadcast.tally[status])}</span>
            </span>
          ))}
        </span>
      ),
    },
  ];

  return (
    <ResponsiveTable
      label="Messages sent"
      rows={broadcasts}
      columns={columns}
      rowKey={(broadcast) => broadcast.id}
      rowHref={(broadcast) => `${basePath}/${broadcast.id}`}
      className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
    />
  );
}
