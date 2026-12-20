import { SchoolRole } from "@/lib/generated/prisma/enums";
import { getSchoolAccess } from "@/lib/authz";
import { buildInvoicePdf } from "@/lib/pdf/invoice";
import { loadInvoiceImages } from "@/lib/pdf/invoice-images";
import { findInvoiceForPdf } from "@/lib/queries/invoices";

/**
 * One of the school's own invoices as a PDF (stage 2, 2026-12-02), the same
 * document a System Monitor downloads. A Route Handler, so neither the school
 * layout nor the Settings page's admin check runs: it checks for itself.
 * School administrators of this school and System Monitors get the PDF; staff,
 * other schools' users, the signed-out, and another school's, a removed or a
 * made-up invoice all get a 404. Inline and never cached, as it shows whether
 * it is paid.
 */

// PDFKit needs Node built-ins; it cannot run on the Edge runtime.
export const runtime = "nodejs";

export const dynamic = "force-dynamic";

const NOT_FOUND = () => new Response("Not found", { status: 404 });

export async function GET(
  _request: Request,
  context: { params: Promise<{ schoolId: string; invoiceId: string }> },
) {
  const { schoolId, invoiceId } = await context.params;

  const access = await getSchoolAccess(schoolId);
  // Settings is for administrators; a monitor's role here is always its own.
  if (!access || access.role === SchoolRole.STAFF) return NOT_FOUND();

  // The server-resolved school, never the id from the URL.
  const invoice = await findInvoiceForPdf(invoiceId, access.school.id);
  if (!invoice) return NOT_FOUND();

  const pdf = await buildInvoicePdf(invoice, await loadInvoiceImages());

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.byteLength),
      "Content-Disposition": `inline; filename="${invoice.number}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
