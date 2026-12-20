import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { canManageStudies } from "@/lib/queries/staff";
import { fetchImageAsPng } from "@/lib/cloudinary";
import { marksheetTable } from "@/lib/excel/marksheet";
import { addTableSheet, createWorkbook, exportFilename, workbookResponse } from "@/lib/excel/workbook";
import { ANNUAL_MARKSHEET, DETAIL_ON, marksOnly } from "@/lib/marksheet";
import { buildMarksheetPdf } from "@/lib/pdf/marksheet";
import { pdfFilename, pdfResponse, wantsPdf } from "@/lib/pdf/table-document";
import { chooseTerm, findMarksClass, isTvetClass, listClassTerms } from "@/lib/queries/marks";
import { getMarksheet } from "@/lib/queries/marksheet";
import { wordingFor } from "@/lib/wording";

/**
 * A class's marksheet as Excel, or as a PDF with `?format=pdf` (2026-12-15,
 * stage 3): a term (`?term=<id>`, else the current one) or the year
 * (`?term=annual`), from `getMarksheet`, the page's own reading, in the
 * page's view: marks only unless `?detail=1` (the user: "Excel follows the
 * view", and the PDF too). Only who manages Studies (2026-12-16), though
 * every member sees the page; it runs that gate itself, since no layout
 * covers a Route Handler, and answers 404 alike for another school's class, a
 * switched-off feature, a year with no terms or a made-up id.
 *
 * The PDF has its own layout (`buildMarksheetPdf`: the subject over its
 * parts, landscape A4 or A3; a TVET class's A3 portrait, as its learner's report; cut into bands when too wide), so it does not go through
 * `tableDownload`; the Excel is an ordinary table sheet.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The logo is printed at about 44pt; this is plenty for a sharp print. */
const LOGO_PIXELS = 240;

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
  const query = new URL(request.url).searchParams;
  const requested = query.get("term") ?? undefined;
  const detailed = query.get("detail") === DETAIL_ON;
  const showYear = requested === ANNUAL_MARKSHEET;
  const term = chooseTerm(terms, showYear ? undefined : requested);

  if (!term) {
    return new Response("Not found", { status: 404 });
  }

  const full = await getMarksheet(
    school.id,
    physicalClass,
    showYear ? { kind: "year", terms } : { kind: "term", term },
  );
  const sheet = detailed ? full : marksOnly(full);

  const w = wordingFor(school);
  const period = showYear ? "the year" : term.name;
  const levelAndTrade = physicalClass.tradeName
    ? `${physicalClass.level} · ${physicalClass.tradeName}`
    : physicalClass.level;
  const title = `${physicalClass.name} marksheet`;
  const meta = [
    `${levelAndTrade} · ${physicalClass.academicYearName} · ${period}`,
    `${detailed ? full.notes.detailed : full.notes.marksOnly} A student is placed once every ${w.subject} is complete for them.`,
  ];
  const filename = [school.name, physicalClass.name, "marksheet", showYear ? physicalClass.academicYearName : term.name];

  if (wantsPdf(request)) {
    const logo = school.logoPublicId ? await fetchImageAsPng(school.logoPublicId, LOGO_PIXELS) : null;
    const pdf = await buildMarksheetPdf({
      school: { name: school.name, location: school.location },
      logo,
      title,
      meta,
      sheet,
      paper: isTvetClass(physicalClass) ? "report" : "fit",
      printedAt: new Date(),
    });

    return pdfResponse(pdf, pdfFilename(...filename));
  }

  const workbook = createWorkbook(school.name);
  addTableSheet(workbook, marksheetTable(sheet, { title: `${school.name} — ${title}`, meta }));

  return workbookResponse(workbook, exportFilename(...filename));
}
