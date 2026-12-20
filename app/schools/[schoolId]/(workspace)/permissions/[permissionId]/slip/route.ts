import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { fetchImageAsPng } from "@/lib/cloudinary";
import { buildPermissionSlipPdf } from "@/lib/pdf/permission-slip";
import { findPermissionForSlip, slipClassName } from "@/lib/queries/permissions";
import { wordingFor } from "@/lib/wording";

/**
 * One permission as a printable A5 slip.
 *
 * A Route Handler for the same reason as the roster PDF: the browser has to
 * navigate to it. It sits outside the Permissions layout's gate, so it runs
 * that gate itself — school access, then the feature — and answers 404 for
 * another school's permission, a switched-off feature, or a made-up id alike.
 *
 * Served inline rather than as an attachment: it opens in the browser's PDF
 * viewer, which offers both Print and Download.
 */

// PDFKit needs Node built-ins; it cannot run on the Edge runtime.
export const runtime = "nodejs";

export const dynamic = "force-dynamic";

const NOT_FOUND = () => new Response("Not found", { status: 404 });

/** The logo is printed at about 44pt; this is plenty for a sharp print. */
const LOGO_PIXELS = 240;

export async function GET(
  _request: Request,
  context: { params: Promise<{ schoolId: string; permissionId: string }> },
) {
  const { schoolId, permissionId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "permissions"))) {
    return NOT_FOUND();
  }

  const { school } = access;

  // The server-resolved school, never the id from the URL.
  const permission = await findPermissionForSlip(school.id, permissionId);

  if (!permission) {
    return NOT_FOUND();
  }

  const [className, logo] = await Promise.all([
    slipClassName(school.id, permission.student.id, permission.createdAt),
    school.logoPublicId
      ? fetchImageAsPng(school.logoPublicId, LOGO_PIXELS)
      : Promise.resolve(null),
  ]);

  const pdf = await buildPermissionSlipPdf({
    reference: permission.id.slice(-8).toUpperCase(),
    school: { name: school.name, location: school.location },
    logo,
    student: {
      name: permission.student.name,
      studentNumber: permission.student.studentNumber,
      className,
    },
    destination: permission.destination,
    reason: permission.reason,
    departsAt: permission.departsAt,
    returnsBy: permission.returnsBy,
    grantedBy: permission.grantedBy.name,
    grantedAt: permission.createdAt,
    returned: permission.returnedAt
      ? {
          at: permission.returnedAt,
          by: permission.returnRecordedBy?.name ?? null,
        }
      : null,
    wording: wordingFor(school),
    printedAt: new Date(),
  });

  const filename = `permission-slip-${permission.student.studentNumber}-${permission.id.slice(-8)}.pdf`;

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.byteLength),
      "Content-Disposition": `inline; filename="${filename}"`,
      // It shows whether the student has returned; never serve a stale copy.
      "Cache-Control": "no-store",
    },
  });
}
