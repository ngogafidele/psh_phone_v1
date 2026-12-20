import { CircleAlert, FileText, ReceiptText } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { ResponsiveTable, type ResponsiveColumn } from "@/components/shared/responsive-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { formatFrancs } from "@/lib/finance";
import { formatDate, formatNumber } from "@/lib/format";
import { INVOICE_STATUS_LABELS } from "@/lib/invoices";
import type { SchoolInvoiceRow, SchoolInvoices as SchoolInvoiceList } from "@/lib/queries/invoices";
import { INVOICE_STATUS_TONE } from "@/lib/status-tones";
import { cn } from "@/lib/utils";

/**
 * The school's invoices from Prime Systems Hub, on its Settings page (stage 2,
 * 2026-12-02). Read only: each invoice's term, dates, total, whether it is
 * paid, and its PDF. Only System Monitors make, change or mark them paid.
 * A table on a desktop, cards on a phone.
 */
export function SchoolInvoices({ schoolId, list }: { schoolId: string; list: SchoolInvoiceList }) {
  if (list.invoices.length === 0) {
    return (
      <EmptyState
        title="No invoices yet"
        description="Invoices from Prime Systems Hub will appear here, each with a PDF to download."
        Icon={ReceiptText}
      />
    );
  }

  const columns: ResponsiveColumn<SchoolInvoiceRow>[] = [
    {
      key: "number",
      header: "Invoice",
      card: "title",
      className: "whitespace-normal",
      cell: (invoice) => (
        <>
          <span className="font-medium tabular-nums">{invoice.number}</span>
          <span className="block text-xs font-normal text-muted-foreground">
            {invoice.term ?? `${invoice.lineCount} ${invoice.lineCount === 1 ? "line" : "lines"}`}
            {invoice.firstLine ? ` · ${invoice.firstLine}` : ""}
          </span>
        </>
      ),
    },
    {
      key: "dates",
      header: "Issued · Due",
      card: "detail",
      cardLabel: "Issued · Due",
      className: "text-sm whitespace-nowrap",
      cell: (invoice) => (
        <>
          <span className="block">{formatDate(invoice.issuedOn)}</span>
          <span
            className={cn(
              "block",
              invoice.status === "OVERDUE" ? "font-medium text-danger-strong" : "text-muted-foreground",
            )}
          >
            Due {formatDate(invoice.dueOn)}
          </span>
        </>
      ),
    },
    {
      key: "total",
      header: "Total",
      card: "detail",
      numeric: true,
      cell: (invoice) => <span className="font-semibold tabular-nums">{formatFrancs(invoice.total)}</span>,
    },
    {
      key: "status",
      header: "Status",
      card: "badge",
      cell: (invoice) => (
        <span className="inline-flex flex-col items-end gap-0.5 md:items-start">
          <StatusBadge
            tone={INVOICE_STATUS_TONE[invoice.status]}
            icon={invoice.status === "OVERDUE" ? CircleAlert : undefined}
          >
            {INVOICE_STATUS_LABELS[invoice.status]}
          </StatusBadge>
          {invoice.paidOn ? (
            <span className="text-xs text-muted-foreground">on {formatDate(invoice.paidOn)}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: "actions",
      header: <span className="sr-only">Download</span>,
      card: "actions",
      cell: (invoice) => (
        <div className="flex md:justify-end">
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={
              <a
                href={`/schools/${schoolId}/settings/invoices/${invoice.id}/pdf`}
                target="_blank"
                rel="noopener"
                aria-label={`PDF of ${invoice.number}`}
              />
            }
          >
            <FileText /> PDF
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {list.outstanding.count === 0 ? (
          "Nothing is waiting to be paid."
        ) : (
          <>
            <span className="font-medium text-foreground tabular-nums">{formatFrancs(list.outstanding.total)}</span>{" "}
            to pay on {formatNumber(list.outstanding.count)}{" "}
            {list.outstanding.count === 1 ? "invoice" : "invoices"}
            {list.overdue.count > 0 ? (
              <span className="font-medium text-danger-strong">
                , {formatFrancs(list.overdue.total)} of it overdue
              </span>
            ) : null}
            .
          </>
        )}
      </p>

      <ResponsiveTable
        label="Invoices"
        rows={list.invoices}
        columns={columns}
        rowKey={(invoice) => invoice.id}
        className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
      />
    </div>
  );
}
