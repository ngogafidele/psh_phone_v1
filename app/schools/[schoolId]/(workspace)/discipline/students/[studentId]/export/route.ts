import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { buildStudentDisciplineWorkbook } from "@/lib/excel/discipline";
import { exportFilename, workbookResponse } from "@/lib/excel/workbook";
import { getAcademicContext } from "@/lib/queries/academic";
import {
  getStudentDisciplineProfile,
  getStudentTermHistory,
  listStudentDecisions,
} from "@/lib/queries/discipline";

/**
 * One student's discipline record for the current term, plus their points in
 * every term of the year, as Excel. Another school's student is a 404.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ schoolId: string; studentId: string }> },
) {
  const { schoolId, studentId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "discipline"))) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const { term } = await getAcademicContext(school.id);

  if (!term) {
    return new Response("Not found", { status: 404 });
  }

  // Scoped to the resolved school: another school's studentId is not found.
  const profile = await getStudentDisciplineProfile(school.id, studentId, term.id);

  if (!profile) {
    return new Response("Not found", { status: 404 });
  }

  const [history, decisions] = await Promise.all([
    getStudentTermHistory(school.id, profile.student.id),
    listStudentDecisions(school.id, profile.student.id),
  ]);

  const workbook = buildStudentDisciplineWorkbook(
    profile,
    history,
    { schoolName: school.name, termName: term.name, generatedAt: new Date() },
    decisions,
  );

  return workbookResponse(
    workbook,
    exportFilename(profile.student.studentNumber, "discipline", term.name),
  );
}
