import type { TableSheet } from "@/lib/excel/workbook";
import { formatDate } from "@/lib/format";
import { INVOICE_STATUS_LABELS, type InvoiceStatus } from "@/lib/invoices";
import { toPrintTable, type PrintTable } from "@/lib/pdf/table-document";
import type { InvoiceFigures } from "@/lib/queries/invoices";

/**
 * A list of invoices as a PDF (stage 3, 2026-12-02): the figures, then one
 * row per invoice. PDF only, at the user's word ("No need for excel, pdf is
 * enough"), so these tables are printed, never put in a workbook. The
 * monitors' copy has a School column; a school's own copy does not.
 */

export type InvoiceListRow = {
  number: string;
  school?: string;
  term: string | null;
  issuedOn: Date;
  dueOn: Date;
  total: number;
  status: InvoiceStatus;
  paidOn: Date | null;
};

type FigureRow = { label: string; figures: InvoiceFigures };

export function invoiceFiguresTable(figures: FigureRow[], meta: string[]): PrintTable {
  const sheet: TableSheet<FigureRow> = {
    name: "Summary",
    title: "Summary",
    meta,
    columns: [
      { header: "", width: 14, value: (row) => row.label },
      { header: "Invoices", width: 10, format: "integer", value: (row) => row.figures.count },
      { header: "Amount (RWF)", width: 16, value: (row) => row.figures.total },
    ],
    rows: figures,
  };
  return toPrintTable(sheet);
}

export function invoiceRowsTable(rows: InvoiceListRow[], options: { withSchool: boolean; meta?: string[] }): PrintTable {
  const sheet: TableSheet<InvoiceListRow> = {
    name: "Invoices",
    title: "Invoices",
    meta: options.meta,
    columns: [
      { header: "Invoice", width: 18, value: (row) => row.number },
      ...(options.withSchool ? [{ header: "School", width: 28, value: (row: InvoiceListRow) => row.school ?? null }] : []),
      { header: "Term", width: 20, value: (row) => row.term },
      { header: "Issued", width: 12, value: (row) => row.issuedOn },
      { header: "Due", width: 12, value: (row) => row.dueOn },
      { header: "Total (RWF)", width: 14, value: (row) => row.total },
      {
        header: "Status",
        width: 18,
        value: (row) =>
          row.paidOn ? `${INVOICE_STATUS_LABELS[row.status]} on ${formatDate(row.paidOn)}` : INVOICE_STATUS_LABELS[row.status],
      },
    ],
    rows,
    // The summary carries the totals; the footnote style is for warnings.
    footnote: rows.length > 0 ? null : "No invoices to list.",
  };
  return toPrintTable(sheet);
}
