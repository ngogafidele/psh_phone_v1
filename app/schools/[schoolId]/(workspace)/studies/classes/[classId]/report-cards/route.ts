import { readFile } from "node:fs/promises";
import path from "node:path";

import { canUseFeature, getSchoolAccess, getSwitchedOffFeatures } from "@/lib/authz";
import { canManageStudies, findSchoolManagerName } from "@/lib/queries/staff";
import { fetchImageAsPng } from "@/lib/cloudinary";
import { slugify } from "@/lib/excel/workbook";
import { getFeature } from "@/lib/features";
import { GENDER_LABELS } from "@/lib/format";
import { buildReportCardsPdf } from "@/lib/pdf/report-card";
import { buildTvetReportsPdf } from "@/lib/pdf/tvet-report";
import { findMarksClass, isTvetClass, listClassTerms } from "@/lib/queries/marks";
import { getClassReportCards } from "@/lib/queries/report-cards";
import { getTvetReports } from "@/lib/queries/tvet";
import { wordingFor } from "@/lib/wording";

/**
 * Report cards for a class, as one PDF with a page per student (Studies,
 * 2026-11-04):
 *
 * - `?period=<termId>`: that term's cards; `?period=annual`: the year's.
 * - `?student=<id>`: that student's card alone (the student's own page).
 *
 * Only who manages Studies (`canManageStudies`: administrators, monitors,
 * the DOS and Studies managers, 2026-12-16), as every class report. It
 * runs that gate itself, and answers 404 alike for another school's class,
 * term or student, a student never in the class, a switched-off feature or a
 * made-up id. Served inline, so it opens in the browser's PDF viewer with
 * Print and Download.
 *
 * A TVET level gets the learner's assessment report instead (TVET Studies
 * stage 3, 2026-12-09; `getTvetReports`, `buildTvetReportsPdf`), from the same
 * links and with the same rules.
 */

// PDFKit needs Node built-ins; it cannot run on the Edge runtime.
export const runtime = "nodejs";

export const dynamic = "force-dynamic";

const NOT_FOUND = () => new Response("Not found", { status: 404 });

/** The logo is printed at about 52pt; this is plenty for a sharp print. */
const LOGO_PIXELS = 240;

/**
 * Rwanda's national emblem, printed in the top-right corner of every card
 * (2026-11-09). Read once and kept; listed in next.config.ts's
 * outputFileTracingIncludes so a standalone build carries it. Should it be
 * missing, the cards are still served, with that corner empty.
 */
let emblem: Promise<Buffer | null> | null = null;
const loadEmblem = () =>
  (emblem ??= readFile(path.join(process.cwd(), "public", "images", "Rwanda.png")).catch(() => null));

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; classId: string }> },
) {
  const { schoolId, classId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  // Report cards are for who manages Studies (2026-12-16): other staff get
  // the same 404 as a made-up id.
  if (!access || !(await canUseFeature(access, "studies")) || !(await canManageStudies(access))) {
    return NOT_FOUND();
  }

  // The server-resolved school, never the id from the URL.
  const { school } = access;
  const physicalClass = await findMarksClass(school.id, classId);

  if (!physicalClass) {
    return NOT_FOUND();
  }

  const params = new URL(request.url).searchParams;
  const period = params.get("period");
  const studentId = params.get("student") ?? undefined;

  const yearTerms = await listClassTerms(school.id, physicalClass.academicYearId);
  // A term's card shows that term and the ones before it (2026-11-09); the
  // year's last term is the annual report, with every term and the year.
  const lastTermId = yearTerms.at(-1)?.id;
  const kind = period === "annual" || (period !== null && period === lastTermId) ? "annual" : "term";
  const index = kind === "annual" ? yearTerms.length - 1 : yearTerms.findIndex((term) => term.id === period);
  const terms = yearTerms.slice(0, index + 1);

  if (index < 0 || terms.length === 0) {
    return NOT_FOUND();
  }

  // Conduct is printed when the school uses Discipline, whoever downloads:
  // the card's content never depends on the viewer.
  const withConduct =
    getFeature("discipline").enabled && !(await getSwitchedOffFeatures(school.id)).includes("discipline");

  const schoolHeader = {
    name: school.name,
    location: school.location,
    contact: [school.postalAddress, school.phone ? `Tel ${school.phone}` : null, school.email].filter(
      (part): part is string => Boolean(part),
    ),
  };
  const periodName = kind === "annual" ? "annual" : terms[terms.length - 1].name;
  const pdfResponse = (pdf: Buffer, filename: string) =>
    new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(pdf.byteLength),
        "Content-Disposition": `inline; filename="${filename}"`,
        // Marks can be entered at any moment; never serve a stale copy.
        "Cache-Control": "no-store",
      },
    });

  if (isTvetClass(physicalClass)) {
    const [{ trade, reports }, logo, emblemPng, schoolManager] = await Promise.all([
      getTvetReports({ schoolId: school.id, physicalClass, kind, terms, withConduct, onlyStudentId: studentId }),
      school.logoPublicId ? fetchImageAsPng(school.logoPublicId, LOGO_PIXELS) : Promise.resolve(null),
      loadEmblem(),
      // The head teacher, printed as the School Manager under the signature line.
      findSchoolManagerName(school.id),
    ]);
    if (reports.length === 0) {
      return NOT_FOUND();
    }

    const pdf = await buildTvetReportsPdf({
      school: schoolHeader,
      logo,
      emblem: emblemPng,
      className: physicalClass.name,
      level: physicalClass.level,
      academicYearName: physicalClass.academicYearName,
      trade,
      schoolManager,
      // Every term gets its columns; those not reached yet stay blank.
      yearTerms: yearTerms.map((term) => term.name),
      reports: reports.map(({ student, report, notes }) => ({
        student: { name: student.name, studentNumber: student.studentNumber },
        report,
        notes,
      })),
      printedAt: new Date(),
    });
    const who = studentId ? reports[0].student.studentNumber : physicalClass.name;
    return pdfResponse(
      pdf,
      `assessment-${studentId ? "report" : "reports"}-${slugify(who)}-${slugify(periodName)}-${slugify(physicalClass.academicYearName)}.pdf`,
    );
  }

  const [{ cards }, logo, emblemPng] = await Promise.all([
    getClassReportCards({
      schoolId: school.id,
      physicalClass,
      kind,
      terms,
      withConduct,
      onlyStudentId: studentId,
    }),
    school.logoPublicId ? fetchImageAsPng(school.logoPublicId, LOGO_PIXELS) : Promise.resolve(null),
    loadEmblem(),
  ]);

  if (cards.length === 0) {
    return NOT_FOUND();
  }

  const pdf = await buildReportCardsPdf({
    school: schoolHeader,
    logo,
    emblem: emblemPng,
    className: physicalClass.name,
    classLevel: physicalClass.level,
    academicYearName: physicalClass.academicYearName,
    cards: cards.map(({ student, card, notes }) => ({
      student: {
        name: student.name,
        studentNumber: student.studentNumber,
        gender: student.gender ? GENDER_LABELS[student.gender] : null,
      },
      card,
      notes,
    })),
    printedAt: new Date(),
    wording: wordingFor(school),
  });

  const who = studentId ? cards[0].student.studentNumber : physicalClass.name;
  return pdfResponse(
    pdf,
    `report-${studentId ? "card" : "cards"}-${slugify(who)}-${slugify(periodName)}-${slugify(physicalClass.academicYearName)}.pdf`,
  );
}
