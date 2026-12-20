import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { canManageStudies } from "@/lib/queries/staff";
import { wordingFor } from "@/lib/wording";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { expelledFromClassTable } from "@/lib/excel/discipline";
import { listExpelledFromClass } from "@/lib/queries/discipline";
import { classResultsTable, classYearTable } from "@/lib/excel/studies";
import {
  chooseTerm,
  findMarksClass,
  getClassResults,
  isTvetClass,
  listClassTerms,
  termRoster,
} from "@/lib/queries/marks";
import { termResultsAnalysis, yearResultsAnalysis } from "@/lib/queries/results-analysis";
import { getClassYear, getPassLines, loadTerms } from "@/lib/queries/tvet";

/**
 * A class's results for a term (`?term=`, else the current one) as Excel, or
 * as a PDF with `?format=pdf` (2026-10-27): positions, subject totals, term
 * total and percentage, worked out from the marks as the page does. Only who
 * manages Studies (2026-12-16); anyone else, or another school's class, is a
 * 404. A TVET level's year
 * (`?view=year`, 2026-12-09) is the page's "The year" table instead.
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
  const searchParams = new URL(request.url).searchParams;
  const term = chooseTerm(terms, searchParams.get("term") ?? undefined);

  if (!term) {
    return new Response("Not found", { status: 404 });
  }

  if (isTvetClass(physicalClass) && searchParams.get("view") === "year") {
    const loaded = await loadTerms(school.id, physicalClass, terms);
    const classYear = await getClassYear(school.id, physicalClass, terms, loaded);
    // The page's analysis under the PDF's table (2026-12-16).
    const analysis =
      classYear.rows.length > 0 && classYear.modules.some((module) => module.assessed)
        ? yearResultsAnalysis({ classYear, loaded, subjectWord: wordingFor(school).subject })
        : null;

    return tableDownload(request, {
      school,
      title: `${physicalClass.name} Results · the year`,
      filename: [physicalClass.name, "results", physicalClass.academicYearName],
      tables: [downloadTable(classYearTable(physicalClass, classYear))],
      analysis: analysis ? { heading: "Analysis", analysis } : null,
    });
  }

  const tvet = isTvetClass(physicalClass);
  // Every term, for the analysis's class average by term; this term's
  // results come from the same reading.
  const [loaded, passLines, expelled] = await Promise.all([
    loadTerms(school.id, physicalClass, terms),
    tvet ? getPassLines(school.id, physicalClass.academicYearId) : null,
    listExpelledFromClass(school.id, physicalClass.id),
  ]);
  const own = loaded.find((entry) => entry.term.id === term.id) ?? null;
  const roster = own ? own.roster : await termRoster(school.id, physicalClass.id, term);
  const all = own ? own.results : await getClassResults(school.id, physicalClass, term.id, roster);
  // A TVET term counts only the modules with tests, as the page does, and
  // names the rest under the table.
  const results = tvet ? { ...all, subjects: all.subjects.filter((subject) => subject.assessed) } : all;
  const notCounted = tvet ? all.subjects.filter((subject) => !subject.assessed).map((subject) => subject.name) : [];

  return tableDownload(request, {
    school,
    title: `${physicalClass.name} Results`,
    filename: [physicalClass.name, "results", term.name],
    tables: [
      downloadTable(classResultsTable(physicalClass, term, results, wordingFor(school), notCounted)),
      // Below, as on the page (2026-11-28).
      ...(expelled.length > 0
        ? [downloadTable(expelledFromClassTable(expelled, physicalClass.name, wordingFor(school)))]
        : []),
    ],
    analysis:
      roster.length > 0 && results.subjects.length > 0
        ? {
            heading: "Analysis",
            analysis: termResultsAnalysis({
              results: all,
              tvet,
              passLines: passLines?.lines ?? null,
              loaded,
              subjectWord: wordingFor(school).subject,
            }),
          }
        : null,
  });
}
