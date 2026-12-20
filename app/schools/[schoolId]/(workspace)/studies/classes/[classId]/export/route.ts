import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { canManageStudies } from "@/lib/queries/staff";
import { wordingFor } from "@/lib/wording";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { expelledFromClassTable } from "@/lib/excel/discipline";
import { listExpelledFromClass } from "@/lib/queries/discipline";
import { classMarksTable } from "@/lib/excel/studies";
import {
  chooseTerm,
  findMarksClass,
  listClassTerms,
  listSubjectProgress,
  termRoster,
} from "@/lib/queries/marks";

/**
 * A class's marking progress for a term (`?term=`, else the current one) as
 * Excel, or as a PDF with `?format=pdf` (2026-10-27). Only who manages
 * Studies (2026-12-16); anyone else, another school's class, or a year with
 * no terms, is a 404.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; classId: string }> },
) {
  const { schoolId, classId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  // Reports are for who manages Studies (2026-12-16): other staff see the
  // page but download nothing, and get the same 404 as a made-up id.
  if (!access || !(await canUseFeature(access, "studies")) || !(await canManageStudies(access))) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const physicalClass = await findMarksClass(school.id, classId);

  if (!physicalClass) {
    return new Response("Not found", { status: 404 });
  }

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const term = chooseTerm(terms, new URL(request.url).searchParams.get("term") ?? undefined);

  if (!term) {
    return new Response("Not found", { status: 404 });
  }

  const [roster, expelled] = await Promise.all([
    termRoster(school.id, physicalClass.id, term),
    listExpelledFromClass(school.id, physicalClass.id),
  ]);
  const subjects = await listSubjectProgress(
    school.id,
    physicalClass,
    term.id,
    roster.map((student) => student.id),
  );

  return tableDownload(request, {
    school,
    title: `${physicalClass.name} Marks`,
    filename: [physicalClass.name, "marks", term.name],
    tables: [
      downloadTable(classMarksTable(physicalClass, term, subjects, roster.length, wordingFor(school))),
      // Below, as on the page (2026-11-28).
      ...(expelled.length > 0
        ? [downloadTable(expelledFromClassTable(expelled, physicalClass.name, wordingFor(school)))]
        : []),
    ],
  });
}
