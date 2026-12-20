import { levelFromSlug } from "@/lib/academic-levels";
import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { wordingFor } from "@/lib/wording";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { levelSubjectsTable } from "@/lib/excel/studies";
import { getAcademicContext } from "@/lib/queries/academic";
import { listLevelSubjects } from "@/lib/queries/studies";

/**
 * One level's subjects as Excel, or as a PDF with `?format=pdf` (2026-10-27),
 * as the level's page lists them. Every member; a level the school does not
 * teach is a 404, as its page is.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; level: string }> },
) {
  const { schoolId, level: slug } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "studies"))) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const w = wordingFor(school);
  const level = levelFromSlug(slug, school);

  if (!level) {
    return new Response("Not found", { status: 404 });
  }

  const { academicYear } = await getAcademicContext(school.id);
  const subjects = await listLevelSubjects(school.id, level, academicYear?.id ?? null);

  return tableDownload(request, {
    school,
    title: `${level} ${w.Subjects}`,
    filename: [level, w.subjects],
    tables: [
      downloadTable(
        levelSubjectsTable(level, subjects, { academicYearName: academicYear?.name ?? null, wording: w }),
      ),
    ],
  });
}
