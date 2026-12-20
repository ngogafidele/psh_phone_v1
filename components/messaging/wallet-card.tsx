import { Clock, Wallet } from "lucide-react";

import { CreditRequestStatusBadge } from "@/components/messaging/credit-request-status";
import { RequestCreditDialog } from "@/components/messaging/request-credit-dialog";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { Card } from "@/components/ui/card";
import { getFeature } from "@/lib/features";
import { formatDateTime, formatNumber } from "@/lib/format";
import { SmsCreditRequestStatus } from "@/lib/generated/prisma/enums";
import type { WalletView } from "@/lib/queries/messaging";
import { cn } from "@/lib/utils";

/**
 * The school's message wallet: SMS left, the open request if there is one,
 * and the way to ask for more. Everyone in the school sees the balance, since
 * it decides whether a notice can go out; only administrators can ask.
 */
export function WalletCard({
  schoolId,
  wallet,
  canRequest,
}: {
  schoolId: string;
  wallet: WalletView;
  canRequest: boolean;
}) {
  const low = wallet.balance <= 0;

  return (
    <Card className="gap-4 px-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "flex size-11 items-center justify-center rounded-xl",
              low ? "bg-danger-soft text-danger-strong" : getFeature("messaging").accent.icon,
            )}
          >
            <Wallet className="size-5" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-medium text-muted-foreground">Message wallet</p>
            <p className="text-3xl font-semibold tracking-tight tabular-nums">
              {formatNumber(wallet.balance)}{" "}
              <span className="text-base font-normal text-muted-foreground">
                SMS left
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              {formatNumber(wallet.granted)} granted · {formatNumber(wallet.used)} used.
              Failed messages are not charged.
            </p>
          </div>
        </div>

        {canRequest && !wallet.pending ? <RequestCreditDialog schoolId={schoolId} primary={low} /> : null}
      </div>

      {wallet.pending ? (
        <div className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning-soft px-3 py-2 text-sm text-warning-strong">
          <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            {formatNumber(wallet.pending.requestedQuantity)} SMS requested by{" "}
            {wallet.pending.requestedBy.name} on {formatDateTime(wallet.pending.createdAt)} —
            waiting for the System Monitor to approve.
          </p>
        </div>
      ) : low ? (
        <p role="status" className="text-sm font-medium text-danger-strong">
          No SMS left, so nothing can be sent — neither messages from here nor
          discipline notices.
          {canRequest ? " Request messages to top it up." : " A school administrator can request more."}
        </p>
      ) : null}
    </Card>
  );
}

/** The school's recent requests and what was decided. */
export function CreditRequestHistory({ wallet }: { wallet: WalletView }) {
  if (wallet.requests.length === 0) {
    return null;
  }

  type Request = WalletView["requests"][number];

  // Cards on a phone, as every list in Messaging now is.
  const columns: ResponsiveColumn<Request>[] = [
    {
      key: "date",
      header: "Date",
      card: "title",
      className: "whitespace-nowrap",
      cell: (request) => (
        <>
          {formatDateTime(request.createdAt)}
          <span className="block text-xs font-normal text-muted-foreground">
            {request.isAllocation
              ? `${(request.approvedQuantity ?? 0) < 0 ? "Reduced" : "Allocated"} by ${request.requestedBy.name}`
              : request.requestedBy.name}
          </span>
        </>
      ),
    },
    {
      key: "status",
      header: "Status",
      card: "badge",
      cell: (request) => (
        <span className="inline-flex flex-col items-end gap-1 md:items-start">
          <CreditRequestStatusBadge
            status={request.status}
            isAllocation={request.isAllocation}
            approvedQuantity={request.approvedQuantity}
          />
          {!request.isAllocation && request.decidedAt && request.decidedBy ? (
            <span className="text-xs text-muted-foreground">
              {request.decidedBy.name}, {formatDateTime(request.decidedAt)}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "asked",
      header: "Asked",
      card: "detail",
      numeric: true,
      cell: (request) => (request.isAllocation ? "—" : formatNumber(request.requestedQuantity)),
    },
    {
      key: "granted",
      header: "Granted",
      card: "detail",
      numeric: true,
      cell: (request) =>
        request.approvedQuantity !== null ? formatNumber(request.approvedQuantity) : "—",
    },
    {
      key: "note",
      header: "Note",
      card: "detail",
      className: "max-w-xs whitespace-normal text-muted-foreground",
      cell: (request) =>
        request.status === SmsCreditRequestStatus.PENDING
          ? request.note ?? "—"
          : request.decisionNote ?? request.note ?? "—",
    },
  ];

  return (
    <ResponsiveTable
      label="Message requests"
      rows={wallet.requests}
      columns={columns}
      rowKey={(request) => request.id}
      className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
    />
  );
}
