import { getSystemMonitor } from "@/lib/authz";
import { buildInvoicePdf } from "@/lib/pdf/invoice";
import { loadInvoiceImages } from "@/lib/pdf/invoice-images";
import { findInvoiceForPdf } from "@/lib/queries/invoices";

/**
 * One invoice as a PDF (2026-12-02), for a System Monitor to print or send
 * to the school. A Route Handler, so the /system layout's gate does not run:
 * it checks for itself, and anyone else, signed out included, gets a 404, as
 * does a removed or made-up invoice. Inline, so the browser's viewer offers
 * Print and Download; never cached, as it shows whether it is paid.
 */

// PDFKit needs Node built-ins; it cannot run on the Edge runtime.
export const runtime = "nodejs";

export const dynamic = "force-dynamic";

const NOT_FOUND = () => new Response("Not found", { status: 404 });

export async function GET(_request: Request, context: { params: Promise<{ invoiceId: string }> }) {
  if (!(await getSystemMonitor())) return NOT_FOUND();

  const { invoiceId } = await context.params;
  const invoice = await findInvoiceForPdf(invoiceId);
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
