import { getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { studentDetailsTable, studentEnrollmentsTable } from "@/lib/excel/student-profile";
import { getStudentProfile } from "@/lib/queries/students";
import { wordingFor } from "@/lib/wording";

/**
 * One student's profile as Excel, or as a PDF with `?format=pdf`
 * (2026-10-27): details, contacts and this year's enrolments. Every member,
 * as the page is (Students cannot be switched off); another school's student,
 * or a deleted one, is a 404.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; studentId: string }> },
) {
  const { schoolId, studentId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const profile = await getStudentProfile(school.id, studentId);

  if (!profile) {
    return new Response("Not found", { status: 404 });
  }

  return tableDownload(request, {
    school,
    title: profile.student.name,
    filename: [profile.student.name, profile.student.studentNumber],
    tables: [
      downloadTable(studentDetailsTable(profile, wordingFor(school))),
      downloadTable(studentEnrollmentsTable(profile, wordingFor(school))),
    ],
  });
}
