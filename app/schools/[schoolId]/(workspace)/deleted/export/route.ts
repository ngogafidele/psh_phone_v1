import { getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import {
  deletedRecordsTable,
  deletedStaffTable,
  deletedStudentsTable,
} from "@/lib/excel/deleted";
import { listDeleted } from "@/lib/queries/deleted";

/**
 * What System Monitors deleted in this school, as Excel or as a PDF with
 * `?format=pdf` (2026-10-27). Monitors only, as the page is; anyone else gets
 * a 404.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string }> },
) {
  const { schoolId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access || access.role !== "SYSTEM_MONITOR") {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const { students, staff, records } = await listDeleted(school.id);

  return tableDownload(request, {
    school,
    title: "Deleted",
    filename: ["deleted"],
    tables: [
      downloadTable(deletedStudentsTable(students)),
      downloadTable(deletedStaffTable(staff)),
      downloadTable(deletedRecordsTable(records)),
    ],
  });
}
