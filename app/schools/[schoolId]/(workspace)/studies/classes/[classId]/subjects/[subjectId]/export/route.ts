import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { wordingFor } from "@/lib/wording";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { markSheetTable, moduleYearTable } from "@/lib/excel/studies";
import { DEFAULT_CAT_PERCENT } from "@/lib/marks";
import { sheetAnalysis, sheetPassLine } from "@/lib/marks-analysis";
import {
  chooseTerm,
  findMarksClass,
  getMarkSheet,
  isTvetClass,
  marksAccess,
  mayEnter,
  listClassTerms,
  newSheetScheme,
  termRoster,
} from "@/lib/queries/marks";
import { getClassYear } from "@/lib/queries/tvet";

/**
 * One subject's mark sheet for a class and term (`?term=`, else the current
 * one) as Excel, or as a PDF with `?format=pdf` (2026-10-27). Since
 * 2026-12-16 only who may mark the subject downloads it (`marksAccess`: who
 * manages Studies, and the subject's own teacher in the class); anyone else,
 * as a subject of another school or not at the class's level, gets a 404. A TVET level's module adds
 * its year (annual average, re-assessment, C/NYC), as its page does
 * (2026-12-09).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; classId: string; subjectId: string }> },
) {
  const { schoolId, classId, subjectId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "studies"))) {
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

  const [view, roster] = await Promise.all([
    getMarkSheet(school.id, physicalClass, subjectId, term.id),
    termRoster(school.id, physicalClass.id, term),
  ]);

  if (!view || !mayEnter(await marksAccess(access, physicalClass), view.subject.id)) {
    return new Response("Not found", { status: 404 });
  }

  // Before the first test there is no sheet, so the subject's own weights
  // and the scheme a new sheet would take, as the page does.
  const weights = view.sheet ?? {
    maxMarks: view.subject.maxMarks,
    catPercent: DEFAULT_CAT_PERCENT,
    scheme: newSheetScheme(physicalClass),
  };
  const classYear = isTvetClass(physicalClass) ? await getClassYear(school.id, physicalClass, terms) : null;
  const yearTable = classYear ? moduleYearTable(physicalClass, subjectId, classYear) : null;

  // The page's analysis, printed under the PDF's tables (2026-12-16).
  const sheet = view.sheet;
  const analysis =
    sheet && sheet.tests.length > 0 && roster.length > 0
      ? sheetAnalysis({
          weights,
          tests: sheet.tests,
          studentIds: roster.map((student) => student.id),
          scores: sheet.scores,
          passLine: sheetPassLine(weights.scheme, view.subject.kind, classYear?.passLines.lines ?? null),
        })
      : null;

  return tableDownload(request, {
    school,
    title: `${view.subject.name} · ${physicalClass.name}`,
    filename: [physicalClass.name, view.subject.name, term.name],
    tables: [
      downloadTable(markSheetTable(physicalClass, term, view, roster, weights, wordingFor(school))),
      ...(yearTable ? [downloadTable(yearTable)] : []),
    ],
    analysis: analysis ? { heading: "Analysis", analysis } : null,
  });
}
