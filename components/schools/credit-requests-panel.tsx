import { CreditRequestStatusBadge } from "@/components/messaging/credit-request-status";
import {
  AllocateCreditDialog,
  type AllocatableSchool,
} from "@/components/schools/allocate-credit-dialog";
import { DecideCreditRequestDialog } from "@/components/schools/decide-credit-request-dialog";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { MonitorCreditRequests } from "@/lib/queries/sms-monitor";

type Pending = MonitorCreditRequests["pending"][number];
type Decided = MonitorCreditRequests["decided"][number];

/**
 * Schools' requests for SMS, on the System Monitor's page. Open requests come
 * first, oldest at the top, each with the school's current balance so the
 * decision is made knowing what they already have. The monitor can also
 * allocate SMS to any school unasked, or take unused SMS back.
 *
 * On a phone each request is a card with Approve and Reject in view (SM-02):
 * deciding a request is the one job monitors do there.
 */
export function CreditRequestsPanel({
  requests,
  schools,
}: {
  requests: MonitorCreditRequests;
  schools: AllocatableSchool[];
}) {
  const pendingColumns: ResponsiveColumn<Pending>[] = [
    {
      key: "school",
      header: "School",
      card: "title",
      className: "whitespace-normal",
      cell: (request) => request.school.name,
    },
    {
      key: "requested",
      header: "Requested",
      card: "meta",
      className: "whitespace-nowrap",
      cell: (request) => (
        <>
          {formatDateTime(request.createdAt)}
          <span className="md:block md:text-xs md:text-muted-foreground">
            <span className="md:hidden"> · by </span>
            {request.requestedBy.name}
          </span>
        </>
      ),
    },
    {
      key: "asked",
      header: "SMS asked",
      card: "detail",
      numeric: true,
      cell: (request) => (
        <span className="font-semibold">{formatNumber(request.requestedQuantity)}</span>
      ),
    },
    {
      key: "wallet",
      header: "Wallet now",
      card: "detail",
      numeric: true,
      cell: (request) => formatNumber(request.schoolBalance),
    },
    {
      key: "reason",
      header: "Reason",
      card: "detail",
      className: "max-w-xs whitespace-normal text-muted-foreground",
      cell: (request) => request.note ?? "—",
    },
    {
      key: "decision",
      header: <span className="sr-only">Decision</span>,
      card: "actions",
      cell: (request) => (
        // Approve (primary) first, Reject beside it (system-monitor.md).
        <div className="flex flex-wrap gap-2 md:justify-end">
          <DecideCreditRequestDialog
            requestId={request.id}
            schoolName={request.school.name}
            requestedQuantity={request.requestedQuantity}
            decision="approve"
            balance={request.schoolBalance}
          />
          <DecideCreditRequestDialog
            requestId={request.id}
            schoolName={request.school.name}
            requestedQuantity={request.requestedQuantity}
            decision="reject"
          />
        </div>
      ),
    },
  ];

  const decidedColumns: ResponsiveColumn<Decided>[] = [
    {
      key: "school",
      header: "School",
      card: "title",
      className: "whitespace-normal",
      cell: (request) => request.school.name,
    },
    {
      key: "decision",
      header: "Decision",
      card: "badge",
      cell: (request) => (
        <CreditRequestStatusBadge
          status={request.status}
          isAllocation={request.isAllocation}
          approvedQuantity={request.approvedQuantity}
        />
      ),
    },
    {
      key: "by",
      header: "By",
      card: "meta",
      className: "whitespace-nowrap text-muted-foreground",
      cell: (request) =>
        request.decidedAt && request.decidedBy
          ? `${request.decidedBy.name}, ${formatDateTime(request.decidedAt)}`
          : null,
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
      cell: (request) => request.decisionNote ?? "—",
    },
  ];

  return (
    <section aria-labelledby="credit-requests" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2 id="credit-requests" className="text-lg font-semibold tracking-tight">
            Message requests
          </h2>
          <p className="text-sm text-muted-foreground">
            {requests.pending.length === 0
              ? "No SMS requests waiting."
              : `${requests.pending.length} ${requests.pending.length === 1 ? "school is" : "schools are"} waiting for a decision.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <AllocateCreditDialog schools={schools} />
          <AllocateCreditDialog schools={schools} mode="reduce" />
        </div>
      </div>

      {requests.pending.length > 0 ? (
        <ResponsiveTable
          label="Message requests waiting"
          rows={requests.pending}
          columns={pendingColumns}
          rowKey={(request) => request.id}
          className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
        />
      ) : null}

      {requests.decided.length > 0 ? (
        <details className="group rounded-xl ring-1 ring-border">
          <summary className="flex min-h-11 cursor-pointer items-center rounded-xl px-4 py-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Recent decisions, allocations and reductions ({requests.decided.length})
          </summary>
          <div className="p-2 md:p-0">
            <ResponsiveTable
              label="Recent decisions, allocations and reductions"
              rows={requests.decided}
              columns={decidedColumns}
              rowKey={(request) => request.id}
            />
          </div>
        </details>
      ) : null}
    </section>
  );
}
