import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { broadcastTable } from "@/lib/excel/broadcast";
import { SchoolRole } from "@/lib/generated/prisma/enums";
import { getBroadcast } from "@/lib/queries/messaging";

/**
 * A broadcast's per-guardian outcome as Excel, or as a PDF with
 * `?format=pdf`. Administrators only, as the
 * broadcast page is; staff and another school's broadcast are both a 404.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; broadcastId: string }> },
) {
  const { schoolId, broadcastId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  // No layout covers a Route Handler, so the Messaging rule is applied here.
  if (
    !access ||
    access.role === SchoolRole.STAFF ||
    !(await canUseFeature(access, "messaging"))
  ) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const broadcast = await getBroadcast(school.id, broadcastId);

  if (!broadcast) {
    return new Response("Not found", { status: 404 });
  }

  return tableDownload(request, {
    school,
    title: "Message Delivery",
    filename: ["message-delivery"],
    tables: [downloadTable(broadcastTable(broadcast, { generatedAt: new Date() }))],
  });
}
