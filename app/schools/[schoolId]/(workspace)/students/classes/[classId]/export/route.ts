import { getSchoolAccess } from "@/lib/authz";
import { expelledFromClassTable } from "@/lib/excel/discipline";
import { listExpelledFromClass } from "@/lib/queries/discipline";
import { buildStudentRosterWorkbook } from "@/lib/excel/student-roster";
import { addTableSheet, exportFilename, workbookResponse } from "@/lib/excel/workbook";
import { getAcademicContext } from "@/lib/queries/academic";
import {
  rosterFilterSummary,
  rosterQueryFromSearchParams,
} from "@/lib/queries/roster-params";
import {
  findClassInSchool,
  listClassRosterForExport,
} from "@/lib/queries/students";
import { wordingFor } from "@/lib/wording";

/**
 * One class's roster as an Excel workbook — the twin of `../download` (PDF).
 * The classId is re-checked against the resolved school, so another school's
 * class is a 404 here too.
 */

// ExcelJS needs Node built-ins; it cannot run on the Edge runtime.
export const runtime = "nodejs";

// A roster reflects enrolment as it stands right now, so this is never cached.
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; classId: string }> },
) {
  const { schoolId, classId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const w = wordingFor(school);

  const physicalClass = await findClassInSchool(school.id, classId);

  if (!physicalClass) {
    return new Response("Not found", { status: 404 });
  }

  const query = rosterQueryFromSearchParams(new URL(request.url).searchParams);

  const [{ term }, roster, expelled] = await Promise.all([
    getAcademicContext(school.id),
    listClassRosterForExport(school.id, physicalClass.id, query),
    listExpelledFromClass(school.id, physicalClass.id),
  ]);

  const workbook = buildStudentRosterWorkbook(roster.students, {
    schoolName: school.name,
    documentTitle: `${w.Class} Roster`,
    subtitle: `${physicalClass.name} · ${physicalClass.level}`,
    academicYearName: physicalClass.academicYear.name,
    termName: term?.name ?? null,
    filterSummary: rosterFilterSummary(query),
    total: roster.total,
    truncated: roster.truncated,
    generatedAt: new Date(),
    showEnrolment: false,
    wording: w,
  });

  // A sheet of its own for those expelled from the class (2026-11-28), as the
  // page lists them below the roster.
  if (expelled.length > 0) {
    addTableSheet(workbook, expelledFromClassTable(expelled, physicalClass.name, w));
  }

  return workbookResponse(
    workbook,
    exportFilename(school.name, physicalClass.name),
  );
}
