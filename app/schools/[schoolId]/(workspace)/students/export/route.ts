import { getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { classesTable } from "@/lib/excel/classes";
import { summaryTable } from "@/lib/excel/summary";
import { getAcademicContext } from "@/lib/queries/academic";
import { getStudentOverview, listClassesWithCounts } from "@/lib/queries/students";
import { wordingFor } from "@/lib/wording";

/**
 * The Students overview as Excel, or as a PDF with `?format=pdf`
 * (2026-10-27): the figures on its cards, then its classes. Every member, as
 * the page is (Students cannot be switched off).
 */

export const runtime = "nodejs";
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
  const w = wordingFor(school);

  const [overview, classes, { academicYear }] = await Promise.all([
    getStudentOverview(school.id),
    listClassesWithCounts(school.id),
    getAcademicContext(school.id),
  ]);

  return tableDownload(request, {
    school,
    title: "Students",
    filename: ["students-overview"],
    tables: [
      downloadTable(
        summaryTable(
          "Students Summary",
          [
            { label: "Total students", value: overview.total },
            { label: "Boys", value: overview.boys },
            { label: "Girls", value: overview.girls },
            { label: w.Classes, value: overview.classes },
          ],
          [academicYear ? `Academic year ${academicYear.name}` : null],
        ),
      ),
      downloadTable(classesTable(classes, { academicYearName: academicYear?.name ?? null, wording: w })),
    ],
  });
}
