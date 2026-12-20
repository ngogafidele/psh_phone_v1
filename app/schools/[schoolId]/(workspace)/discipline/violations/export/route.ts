import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { buildViolationsWorkbook } from "@/lib/excel/discipline";
import { exportFilename, workbookResponse } from "@/lib/excel/workbook";
import { listViolations } from "@/lib/queries/discipline";

/**
 * The school's violations as Excel (2026-10-27), as the Violations page lists
 * them. Every member, staff included; the same gate as the page, so a
 * switched-off Discipline or another school is a 404.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  const violations = await listViolations(school.id);

  const workbook = buildViolationsWorkbook(violations, {
    schoolName: school.name,
    generatedAt: new Date(),
  });

  return workbookResponse(workbook, exportFilename(school.name, "violations"));
}
