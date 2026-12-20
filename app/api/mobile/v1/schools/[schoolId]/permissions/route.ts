import { grantPermissionAction } from "@/app/schools/[schoolId]/(workspace)/permissions/actions";
import { getFeatureAccess } from "@/lib/authz";
import {
  ACTION_DENIAL,
  failure,
  formDataFrom,
  iso,
  json,
  notFound,
  readJson,
  withMobileAuth,
} from "@/lib/mobile/route";
import { PERMISSION_STATUSES, permissionStatus, type PermissionStatus } from "@/lib/permissions";
import { getPermissionSummary, listPermissions } from "@/lib/queries/permissions";

/**
 * Permissions to leave, for the gate.
 *
 *   GET  ?status=out|overdue|upcoming|returned&page=N  the log, newest first,
 *        25 to a page, with the counts behind the website's stat cards.
 *   POST grants one, through the website's own `grantPermissionAction`.
 */
export const GET = withMobileAuth<{ schoolId: string }>(async (request, { params }) => {
  const access = await getFeatureAccess(params.schoolId, "permissions");

  if (!access) {
    return notFound();
  }

  const search = new URL(request.url).searchParams;
  const statusParam = search.get("status");
  const status = PERMISSION_STATUSES.includes(statusParam as PermissionStatus)
    ? (statusParam as PermissionStatus)
    : undefined;
  const page = Number(search.get("page") ?? 1) || 1;
  const now = new Date();

  const [list, summary] = await Promise.all([
    listPermissions(access.school.id, { status, page }, now),
    getPermissionSummary(access.school.id, now),
  ]);

  return json({
    ok: true,
    summary,
    page: list.page,
    pageCount: list.pageCount,
    total: list.total,
    permissions: list.permissions.map((row) => ({
      id: row.id,
      destination: row.destination,
      reason: row.reason,
      departsAt: iso(row.departsAt),
      returnsBy: iso(row.returnsBy),
      returnedAt: iso(row.returnedAt),
      status: permissionStatus(row, now),
      student: row.student,
      grantedBy: row.grantedBy,
      returnRecordedBy: row.returnRecordedBy,
      parentNotice: row.guardianNotice ? { status: row.guardianNotice.status } : null,
    })),
  });
});

/**
 * Body: { studentId, destination, reason, departsAt, returnsBy, notifyParent }.
 * Times are Kigali wall-clock "YYYY-MM-DDTHH:mm", as the website's form sends.
 * Texting Parent 1 happens only when `notifyParent` is true.
 */
export const POST = withMobileAuth<{ schoolId: string }>(async (request, { params }) => {
  if (!(await getFeatureAccess(params.schoolId, "permissions"))) {
    return notFound();
  }

  const body = await readJson(request);

  if (!body) {
    return failure(400, "Check the details of the permission.");
  }

  const form = formDataFrom(body, ["studentId", "destination", "reason", "departsAt", "returnsBy"]);

  if (body.notifyParent === true) {
    form.set("notifyGuardian", "true");
  }

  const result = await grantPermissionAction(params.schoolId, form);

  if (!result.ok) {
    return result.error === ACTION_DENIAL
      ? notFound()
      : failure(422, result.error, { fieldErrors: result.fieldErrors });
  }

  return json(
    {
      ok: true,
      permissionId: result.permissionId,
      studentName: result.studentName,
      parentNotice: result.notice,
    },
    201,
  );
});
