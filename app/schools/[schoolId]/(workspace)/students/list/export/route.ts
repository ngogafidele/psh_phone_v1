import { getSchoolAccess } from "@/lib/authz";
import { buildStudentRosterWorkbook } from "@/lib/excel/student-roster";
import { exportFilename, workbookResponse } from "@/lib/excel/workbook";
import { getAcademicContext } from "@/lib/queries/academic";
import {
  rosterFilterSummary,
  rosterQueryFromSearchParams,
} from "@/lib/queries/roster-params";
import { listSchoolRosterForExport } from "@/lib/queries/students";

/**
 * The student roster as an Excel workbook — the twin of `../download` (PDF),
 * with the same gate, the same filters and the same row cap.
 */

// ExcelJS needs Node built-ins; it cannot run on the Edge runtime.
export const runtime = "nodejs";

// A roster reflects enrolment as it stands right now, so this is never cached.
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string }> },
) {
  const { schoolId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const query = rosterQueryFromSearchParams(new URL(request.url).searchParams);

  const [{ academicYear, term }, roster] = await Promise.all([
    getAcademicContext(school.id),
    listSchoolRosterForExport(school.id, query),
  ]);

  const workbook = buildStudentRosterWorkbook(roster.students, {
    schoolName: school.name,
    documentTitle: "Student Roster",
    academicYearName: academicYear?.name ?? null,
    termName: term?.name ?? null,
    filterSummary: rosterFilterSummary(query),
    total: roster.total,
    truncated: roster.truncated,
    generatedAt: new Date(),
  });

  return workbookResponse(workbook, exportFilename(school.name, "students"));
}
