import { getSchoolAccess } from "@/lib/authz";
import { buildStudentImportTemplate } from "@/lib/excel/student-import";
import { exportFilename, workbookResponse } from "@/lib/excel/workbook";
import { wordingFor } from "@/lib/wording";

/**
 * The blank workbook the student import expects. Holds no school data, but is
 * still behind the school gate, and like the import itself it is for System
 * Monitors only: anyone else gets a 404.
 */

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ schoolId: string }> },
) {
  const { schoolId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access || access.role !== "SYSTEM_MONITOR") {
    return new Response("Not found", { status: 404 });
  }

  const workbook = buildStudentImportTemplate(access.school.name, wordingFor(access.school));

  return workbookResponse(
    workbook,
    exportFilename(access.school.name, "student-import-template"),
  );
}
