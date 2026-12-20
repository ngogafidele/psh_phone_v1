import { SchoolRole } from "@/lib/generated/prisma/enums";
import { getSchoolAccess } from "@/lib/authz";
import { invoiceFiguresTable, invoiceRowsTable } from "@/lib/pdf/invoice-list";
import { pdfFilename, tablePdfResponse } from "@/lib/pdf/table-document";
import { listSchoolInvoices } from "@/lib/queries/invoices";

/**
 * The school's invoices from Prime Systems Hub as one PDF (stage 3,
 * 2026-12-02), as its Settings page lists them. PDF only (no Excel, at the
 * user's word). A Route Handler, so it checks for itself: the school's
 * administrators and System Monitors; staff, other schools' users and the
 * signed-out get a 404. The list is read with the server-resolved school.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ schoolId: string }> }) {
  const { schoolId } = await context.params;

  const access = await getSchoolAccess(schoolId);
  if (!access || access.role === SchoolRole.STAFF) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const list = await listSchoolInvoices(school.id);
  const paid = list.invoices.filter((invoice) => invoice.status === "PAID");

  const tables = [
    invoiceFiguresTable(
      [
        { label: "To pay", figures: list.outstanding },
        { label: "Overdue", figures: list.overdue },
        { label: "Paid", figures: { count: paid.length, total: paid.reduce((sum, row) => sum + row.total, 0) } },
      ],
      ["From Prime Systems Hub Ltd. To pay includes the overdue."],
    ),
    invoiceRowsTable(list.invoices, { withSchool: false, meta: ["Each invoice's PDF, on the Settings page, has the bank details to pay by."] }),
  ];

  return tablePdfResponse({
    school,
    title: "Invoices",
    tables,
    filename: pdfFilename(school.name, "invoices"),
  });
}
