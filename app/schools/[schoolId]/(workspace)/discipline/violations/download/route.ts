import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { fetchImageAsPng } from "@/lib/cloudinary";
import { slugify } from "@/lib/excel/workbook";
import { buildViolationListPdf } from "@/lib/pdf/violation-list";
import { listViolations } from "@/lib/queries/discipline";

/**
 * The school's violations as a PDF (2026-10-27), as the Violations page lists
 * them. Every member, staff included. It sits outside the Discipline layout's
 * gate, so it runs that gate itself: a switched-off Discipline or another
 * school is a 404. Saved as a file, like the roster PDF.
 */

// PDFKit needs Node built-ins; it cannot run on the Edge runtime.
export const runtime = "nodejs";

export const dynamic = "force-dynamic";

/** The logo is printed at about 48pt; this is plenty for a sharp print. */
const LOGO_PIXELS = 240;

export async function GET(
  _request: Request,
  context: { params: Promise<{ schoolId: string }> },
) {
  const { schoolId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "discipline"))) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;

  const [violations, logo] = await Promise.all([
    listViolations(school.id),
    school.logoPublicId
      ? fetchImageAsPng(school.logoPublicId, LOGO_PIXELS)
      : Promise.resolve(null),
  ]);

  const pdf = await buildViolationListPdf({
    school: { name: school.name, location: school.location },
    logo,
    violations,
    printedAt: new Date(),
  });

  const filename = `${slugify(school.name, "school")}-violations.pdf`;

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.byteLength),
      "Content-Disposition": `attachment; filename="${filename}"`,
      // Violations can be changed at any moment; never serve a stale copy.
      "Cache-Control": "no-store",
    },
  });
}
