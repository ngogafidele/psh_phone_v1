import { getSystemMonitor } from "@/lib/authz";
import { COMPANY } from "@/lib/company";
import { prisma } from "@/lib/db";
import { invoiceFiguresTable, invoiceRowsTable } from "@/lib/pdf/invoice-list";
import { pdfFilename, tablePdfResponse } from "@/lib/pdf/table-document";
import { INVOICE_STATUS_FILTERS, listInvoices, type InvoiceStatusFilter } from "@/lib/queries/invoices";

/**
 * The invoices list as a PDF (stage 3, 2026-12-02), as the page shows it:
 * the same `?school=` and `?status=` filters, unknown ones ignored. PDF only
 * (no Excel, at the user's word). System Monitors only: a Route Handler is
 * not covered by the /system layout's guard, so it checks for itself, and
 * anyone else, signed out included, gets a 404. The company stands in the
 * letterhead.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<InvoiceStatusFilter, string> = {
  outstanding: "Outstanding (unpaid and overdue)",
  overdue: "Overdue",
  paid: "Paid",
};

export async function GET(request: Request) {
  if (!(await getSystemMonitor())) {
    return new Response("Not found", { status: 404 });
  }

  const params = new URL(request.url).searchParams;
  const rawStatus = params.get("status");
  const status = INVOICE_STATUS_FILTERS.includes(rawStatus as InvoiceStatusFilter)
    ? (rawStatus as InvoiceStatusFilter)
    : undefined;

  const rawSchool = params.get("school");
  const school = rawSchool
    ? await prisma.school.findUnique({ where: { id: rawSchool }, select: { id: true, name: true } })
    : null;

  const list = await listInvoices({ schoolId: school?.id, status });

  const scope = school ? `School: ${school.name}.` : "All schools.";
  const tables = [
    invoiceFiguresTable(
      [
        { label: "Outstanding", figures: list.outstanding },
        { label: "Overdue", figures: list.overdue },
        { label: "Paid", figures: list.paid },
      ],
      [scope, "Outstanding includes the overdue. Removed invoices are left out."],
    ),
    invoiceRowsTable(
      list.invoices.map((invoice) => ({
        number: invoice.number,
        school: invoice.school.name,
        term: invoice.term?.label ?? null,
        issuedOn: invoice.issuedOn,
        dueOn: invoice.dueOn,
        total: invoice.total,
        status: invoice.status,
        paidOn: invoice.paidOn,
      })),
      { withSchool: !school, meta: [status ? `Showing: ${STATUS_LABELS[status]}.` : "Showing: all."] },
    ),
  ];

  return tablePdfResponse({
    school: { name: COMPANY.name, location: COMPANY.address, logoPublicId: null },
    title: "Invoices to schools",
    tables,
    filename: pdfFilename(COMPANY.name, "invoices", ...(school ? [school.name] : []), ...(status ? [status] : [])),
  });
}
