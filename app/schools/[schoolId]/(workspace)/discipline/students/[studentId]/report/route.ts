import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { fetchImageAsPng } from "@/lib/cloudinary";
import { formatDate } from "@/lib/format";
import { buildDisciplineReportPdf } from "@/lib/pdf/discipline-report";
import { getAcademicContext } from "@/lib/queries/academic";
import { wordingFor } from "@/lib/wording";
import {
  findClassInYear,
  findSchoolTerm,
  getDisciplineSettings,
  getStudentDisciplineProfile,
  listStudentDecisions,
} from "@/lib/queries/discipline";

/**
 * One student's discipline for one term, as a PDF report. The current term
 * unless `?term=` names another of the school's terms.
 *
 * Open to every member, like the Excel download beside it. It sits outside
 * the Discipline layout's gate, so it runs that gate itself, and answers 404
 * alike for another school's student, another school's term, a switched-off
 * feature or a made-up id.
 *
 * Served inline, so it opens in the browser's PDF viewer with Print and
 * Download.
 */

// PDFKit needs Node built-ins; it cannot run on the Edge runtime.
export const runtime = "nodejs";

export const dynamic = "force-dynamic";

const NOT_FOUND = () => new Response("Not found", { status: 404 });

/** The logo is printed at about 48pt; this is plenty for a sharp print. */
const LOGO_PIXELS = 240;

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; studentId: string }> },
) {
  const { schoolId, studentId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "discipline"))) {
    return NOT_FOUND();
  }

  const { school } = access;
  const requested = new URL(request.url).searchParams.get("term");
  const termId = requested ?? (await getAcademicContext(school.id)).term?.id;

  // The server-resolved school, never the id from the URL.
  const term = termId ? await findSchoolTerm(school.id, termId) : null;

  if (!term) {
    return NOT_FOUND();
  }

  const profile = await getStudentDisciplineProfile(school.id, studentId, term.id);

  if (!profile) {
    return NOT_FOUND();
  }

  const { student } = profile;

  const [className, logo, { redLine }, decisions] = await Promise.all([
    findClassInYear(school.id, student.id, term.academicYearId),
    school.logoPublicId
      ? fetchImageAsPng(school.logoPublicId, LOGO_PIXELS)
      : Promise.resolve(null),
    getDisciplineSettings(school.id),
    listStudentDecisions(school.id, student.id),
  ]);

  const pdf = await buildDisciplineReportPdf({
    school: { name: school.name, location: school.location },
    logo,
    wording: wordingFor(school),
    student: { name: student.name, studentNumber: student.studentNumber, className },
    term: {
      name: term.name,
      academicYearName: term.academicYear.name,
      startDate: term.startDate,
      endDate: term.endDate,
    },
    points: profile.points,
    // The profile lists newest first; a report reads oldest first.
    records: [...profile.records].reverse().map((record) => ({
      occurredAt: record.occurredAt,
      violation: record.violation.name,
      category: record.violation.category,
      pointsDeducted: record.pointsDeducted,
      recordedBy: record.recordedBy.name,
      notes: record.notes,
    })),
    redLine,
    // This term's, oldest first (2026-11-28); listed newest first.
    decisions: decisions
      .filter((decision) => decision.termId === term.id)
      .reverse()
      .map((decision) => ({
        decidedAt: decision.decidedAt,
        decision: decision.decisionType.name,
        expelled: decision.expelledStudent,
        startsOn: decision.startsOn,
        endsOn: decision.endsOn,
        pointsAtDecision: decision.pointsAtDecision,
        redLineAtDecision: decision.redLineAtDecision,
        forViolation: decision.disciplineRecord
          ? `${decision.disciplineRecord.violation.name} on ${formatDate(decision.disciplineRecord.occurredAt)}`
          : null,
        decidedBy: decision.decidedBy.name,
        notes: decision.notes,
      })),
    printedAt: new Date(),
  });

  const termSlug = `${term.name}-${term.academicYear.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const filename = `discipline-report-${student.studentNumber}-${termSlug}.pdf`;

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.byteLength),
      "Content-Disposition": `inline; filename="${filename}"`,
      // Records can be added at any moment; never serve a stale copy.
      "Cache-Control": "no-store",
    },
  });
}
