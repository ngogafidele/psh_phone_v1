import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { permissionsTable } from "@/lib/excel/permissions";
import { PERMISSION_STATUSES, type PermissionStatus } from "@/lib/permissions";
import { listPermissionsForExport } from "@/lib/queries/permissions";

/**
 * The permissions log as Excel, or as a PDF with `?format=pdf` (2026-10-27),
 * with the page's status filter. Every member, as the page is; no layout
 * covers a Route Handler, so the Permissions switch is checked here.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string }> },
) {
  const { schoolId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "permissions"))) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const raw = new URL(request.url).searchParams.get("status");
  const status = PERMISSION_STATUSES.includes(raw as PermissionStatus)
    ? (raw as PermissionStatus)
    : undefined;

  const now = new Date();
  const list = await listPermissionsForExport(school.id, status, now);

  return tableDownload(request, {
    school,
    title: "Permissions",
    filename: ["permissions", ...(status ? [status] : [])],
    tables: [
      downloadTable(
        permissionsTable(list.permissions, {
          status,
          total: list.total,
          truncated: list.truncated,
          now,
        }),
      ),
    ],
  });
}
