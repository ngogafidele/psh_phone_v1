import { CircleAlert, CircleCheck, Download, FileText, Pencil, Plus, ReceiptText } from "lucide-react";
import Link from "next/link";

import { InvoiceDialog } from "@/components/finance/invoice-dialog";
import { InvoiceHistoryDialog } from "@/components/finance/invoice-history-dialog";
import { MarkPaidDialog, UndoPaidButton } from "@/components/finance/invoice-payment";
import { InvoiceSchoolFilter } from "@/components/finance/invoice-school-filter";
import { RemoveEntryButton } from "@/components/finance/remove-entry-button";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ResponsiveTable, type ResponsiveColumn } from "@/components/shared/responsive-table";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { formatFrancs } from "@/lib/finance";
import { formatDate, formatNumber } from "@/lib/format";
import { INVOICE_STATUS_LABELS } from "@/lib/invoices";
import {
  invoiceFormValues,
  type InvoiceList,
  type InvoiceRow,
  type InvoiceStatusFilter,
  type InvoiceTermOption,
} from "@/lib/queries/invoices";
import { INVOICE_STATUS_TONE } from "@/lib/status-tones";
import { cn } from "@/lib/utils";

const FILTER_EMPTY: Record<InvoiceStatusFilter, string> = {
  outstanding: "Nothing is waiting to be paid.",
  overdue: "No invoice is past its due date.",
  paid: "No invoice has been marked paid yet.",
};

/**
 * The invoices Prime Systems Hub has given schools (`/system/finances/invoices`,
 * 2026-12-02): what is owed and overdue, then every invoice with its PDF,
 * Edit, Mark paid or Undo paid, History and Remove. A table on a desktop,
 * cards on a phone. Statuses and totals are worked out on each read.
 */
export function InvoicesPanel({
  list,
  schools,
  termsBySchool,
  today,
  filter,
}: {
  list: InvoiceList;
  schools: { id: string; name: string }[];
  termsBySchool: Record<string, InvoiceTermOption[]>;
  today: string;
  filter: { schoolId?: string; status?: InvoiceStatusFilter };
}) {
  const newInvoice = (
    <InvoiceDialog
      schools={schools}
      termsBySchool={termsBySchool}
      today={today}
      trigger={
        <Button>
          <Plus /> New invoice
        </Button>
      }
    />
  );

  const href = (status?: InvoiceStatusFilter) => {
    const params = new URLSearchParams();
    if (filter.schoolId) params.set("school", filter.schoolId);
    if (status) params.set("status", status);
    const query = params.toString();
    return query ? `/system/finances/invoices?${query}` : "/system/finances/invoices";
  };

  // The list as a PDF, with the filters in view (PDF only: no Excel, at the user's word).
  const downloadParams = new URLSearchParams();
  if (filter.schoolId) downloadParams.set("school", filter.schoolId);
  if (filter.status) downloadParams.set("status", filter.status);
  const downloadQuery = downloadParams.toString();
  const download = (
    <Button
      variant="outline"
      nativeButton={false}
      render={<a href={`/system/finances/invoices/download${downloadQuery ? `?${downloadQuery}` : ""}`} download />}
    >
      <Download /> Download PDF
    </Button>
  );

  const allCount = list.outstanding.count + list.paid.count;
  const chips: { label: string; status?: InvoiceStatusFilter; count: number }[] = [
    { label: "All", count: allCount },
    { label: "Outstanding", status: "outstanding", count: list.outstanding.count },
    { label: "Overdue", status: "overdue", count: list.overdue.count },
    { label: "Paid", status: "paid", count: list.paid.count },
  ];

  const columns: ResponsiveColumn<InvoiceRow>[] = [
    {
      key: "number",
      header: "Invoice",
      card: "title",
      className: "whitespace-normal",
      cell: (invoice) => (
        <>
          <span className="font-medium tabular-nums">{invoice.number}</span>
          <span className="block text-xs font-normal text-muted-foreground">
            {invoice.lines.length} {invoice.lines.length === 1 ? "line" : "lines"}
            {invoice.lines[0] ? ` · ${invoice.lines[0].description}` : ""}
          </span>
        </>
      ),
    },
    {
      key: "school",
      header: "School",
      card: "meta",
      className: "whitespace-normal",
      cell: (invoice) => (
        <>
          {invoice.school.name}
          {invoice.term ? (
            <span className="block text-xs text-muted-foreground">{invoice.term.label}</span>
          ) : null}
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
          <span className={cn("block", invoice.status === "OVERDUE" ? "font-medium text-danger-strong" : "text-muted-foreground")}>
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
          <StatusBadge tone={INVOICE_STATUS_TONE[invoice.status]} icon={invoice.status === "OVERDUE" ? CircleAlert : undefined}>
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
      header: <span className="sr-only">Actions</span>,
      card: "actions",
      cell: (invoice) => (
        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={
              <a href={`/system/finances/invoices/${invoice.id}/pdf`} target="_blank" rel="noopener" />
            }
          >
            <FileText /> PDF
          </Button>
          {invoice.status === "PAID" ? (
            <UndoPaidButton invoiceId={invoice.id} number={invoice.number} />
          ) : (
            <MarkPaidDialog invoiceId={invoice.id} number={invoice.number} today={today} />
          )}
          <InvoiceDialog
            schools={schools}
            termsBySchool={termsBySchool}
            today={today}
            existing={invoiceFormValues(invoice)}
            trigger={
              <Button variant="ghost" size="icon-sm" aria-label={`Edit ${invoice.number}`}>
                <Pencil />
              </Button>
            }
          />
          <InvoiceHistoryDialog invoiceId={invoice.id} number={invoice.number} />
          <RemoveEntryButton kind="invoice" id={invoice.id} label={`invoice ${invoice.number}`} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invoices"
        description="What Prime Systems Hub has invoiced schools, and whether it has been paid. Marking one paid does not record revenue: record the payment on the Finances page too."
        actions={
          list.anyInvoices ? (
            <>
              {download}
              {newInvoice}
            </>
          ) : (
            newInvoice
          )
        }
      />

      {!list.anyInvoices ? (
        <EmptyState
          title="No invoices yet"
          description="Make an invoice for a school: its lines, the term it is for and when it is due. Download it as a PDF to send or print."
          Icon={ReceiptText}
          action={newInvoice}
        />
      ) : (
        <>
          <StatGrid className="xl:grid-cols-3">
            <StatCard
              label="Outstanding"
              value={formatFrancs(list.outstanding.total)}
              hint={`${formatNumber(list.outstanding.count)} unpaid`}
              Icon={ReceiptText}
              tone="warning"
            />
            <StatCard
              label="Overdue"
              value={formatFrancs(list.overdue.total)}
              hint={`${formatNumber(list.overdue.count)} past their due date`}
              Icon={CircleAlert}
              tone={list.overdue.count > 0 ? "danger" : "default"}
            />
            <StatCard
              label="Paid"
              value={formatFrancs(list.paid.total)}
              hint={`${formatNumber(list.paid.count)} invoices`}
              Icon={CircleCheck}
              tone="success"
            />
          </StatGrid>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
              {chips.map((chip) => {
                const active = chip.status === filter.status;
                return (
                  <Link
                    key={chip.label}
                    href={href(chip.status)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors outline-none pointer-coarse:h-11 pointer-coarse:px-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                      active ? "border-primary bg-primary text-primary-foreground" : "border-input hover:bg-secondary",
                    )}
                  >
                    {chip.label}
                    <span className={cn("tabular-nums", active ? "font-semibold" : "text-muted-foreground")}>
                      {formatNumber(chip.count)}
                    </span>
                  </Link>
                );
              })}
            </nav>
            <InvoiceSchoolFilter schools={schools} value={filter.schoolId ?? ""} />
          </div>

          {list.invoices.length === 0 ? (
            <EmptyState
              title="No invoices to show"
              description={filter.status ? FILTER_EMPTY[filter.status] : "This school has no invoices yet."}
              Icon={ReceiptText}
            />
          ) : (
            <ResponsiveTable
              label="Invoices"
              rows={list.invoices}
              columns={columns}
              rowKey={(invoice) => invoice.id}
              className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
            />
          )}
        </>
      )}
    </div>
  );
}
