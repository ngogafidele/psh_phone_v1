import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { buildMarksTemplate, kindsFor, type ImportTest } from "@/lib/excel/marks-import";
import { exportFilename, workbookResponse } from "@/lib/excel/workbook";
import { nextTestTitle, type ModuleKindName, type SchemeName } from "@/lib/marks";
import {
  chooseTerm,
  findMarksClass,
  getMarkSheet,
  listClassTerms,
  marksAccess,
  mayEnter,
  newSheetScheme,
  termRoster,
} from "@/lib/queries/marks";

/**
 * The Excel file a subject's marks are uploaded from (2026-12-10): the
 * class's list for the term (`?term=`, else the current one) and the column
 * of the one assessment chosen in the dialog, holding the marks given so far
 * (see `chooseAssessment`); with no choice, a column per assessment.
 * Only who may mark the subject gets it, as only they may upload it; anyone
 * else, and a class or subject of another school, gets a 404.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; classId: string; subjectId: string }> },
) {
  const { schoolId, classId, subjectId } = await context.params;
  const notFound = () => new Response("Not found", { status: 404 });

  const access = await getSchoolAccess(schoolId);
  if (!access || !(await canUseFeature(access, "studies"))) return notFound();

  const { school } = access;
  const physicalClass = await findMarksClass(school.id, classId);
  if (!physicalClass) return notFound();

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const term = chooseTerm(terms, new URL(request.url).searchParams.get("term") ?? undefined);
  if (!term) return notFound();

  const view = await getMarkSheet(school.id, physicalClass, subjectId, term.id);
  if (!view || !mayEnter(await marksAccess(access, physicalClass), view.subject.id)) return notFound();

  const scheme = view.sheet?.scheme ?? newSheetScheme(physicalClass);
  const tests = view.sheet?.tests ?? [];
  const chosen = chooseAssessment(new URL(request.url).searchParams, {
    scheme,
    moduleKind: view.subject.kind,
    tests,
    canAdd: view.subject.isActive,
  });
  if (chosen === "invalid") return notFound();

  const roster = await termRoster(school.id, physicalClass.id, term);
  const workbook = buildMarksTemplate({
    schoolName: school.name,
    subjectName: view.subject.name,
    className: physicalClass.name,
    termName: term.name,
    academicYearName: physicalClass.academicYearName,
    scheme,
    moduleKind: view.subject.kind,
    tests: chosen ? [chosen.test] : tests,
    roster,
    scores: view.sheet?.scores ?? {},
    single: chosen ? { isNew: chosen.isNew } : undefined,
  });

  return workbookResponse(
    workbook,
    exportFilename(
      school.name,
      physicalClass.name,
      view.subject.name,
      term.name,
      ...(chosen ? [chosen.test.title] : []),
      "marks-upload",
    ),
  );
}

/**
 * The one assessment the template is for (2026-12-10): `?assessment=<id>`, a
 * test on the sheet, or `?kind=<KIND>&max=<n>`, a new one, named as the Add
 * buttons name it. No choice is the whole sheet's template. Anything the sheet
 * could not take (a kind the module does not take, a second exam, a
 * switched-off subject, a maximum out of range) is "invalid".
 */
function chooseAssessment(
  params: URLSearchParams,
  sheet: { scheme: SchemeName; moduleKind: ModuleKindName | null; tests: ImportTest[]; canAdd: boolean },
): { test: ImportTest; isNew: boolean } | null | "invalid" {
  const id = params.get("assessment");
  if (id) {
    const test = sheet.tests.find((each) => each.id === id);
    return test ? { test, isNew: false } : "invalid";
  }

  const kind = params.get("kind");
  if (!kind) return null;
  const max = params.get("max") ?? "";
  if (!sheet.canAdd || !/^\d{1,4}$/.test(max)) return "invalid";
  const maxScore = Number(max);
  if (maxScore < 1 || maxScore > 1000) return "invalid";

  const allowed = kindsFor(sheet.scheme, sheet.moduleKind);
  const found = allowed.find((each) => each === kind);
  if (!found) return "invalid";
  if (found === "EXAM" && sheet.tests.some((test) => test.kind === "EXAM")) return "invalid";

  const title = nextTestTitle(found, sheet.tests.map((test) => test.title));
  return { test: { id: "new", kind: found, title, maxScore }, isNew: true };
}
