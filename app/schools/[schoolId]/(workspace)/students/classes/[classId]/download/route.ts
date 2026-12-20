import { getSchoolAccess } from "@/lib/authz";
import { buildStudentRosterPdf } from "@/lib/pdf/student-roster";
import { getAcademicContext } from "@/lib/queries/academic";
import {
  rosterFilterSummary,
  rosterQueryFromSearchParams,
} from "@/lib/queries/roster-params";
import {
  findClassInSchool,
  listClassRosterForExport,
} from "@/lib/queries/students";
import { wordingFor } from "@/lib/wording";

/**
 * One class's roster as a downloadable PDF.
 *
 * The school-wide twin of this lives at /students/list/download; both go
 * through `getSchoolAccess` and answer 404 rather than 403, so a download URL
 * never becomes the one place that confirms a class exists. The classId is
 * re-checked against the resolved school for the same reason. The Excel twin
 * is `../export/route.ts`.
 */

// PDFKit needs Node built-ins; it cannot run on the Edge runtime.
export const runtime = "nodejs";

// A roster reflects enrolment as it stands right now, so this is never cached.
export const dynamic = "force-dynamic";

/** A filename the browser and the file system will both accept. */
function slugify(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "class"
  );
}

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; classId: string }> },
) {
  const { schoolId, classId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const w = wordingFor(school);

  // Scoped to the resolved school: another school's classId is not found.
  const physicalClass = await findClassInSchool(school.id, classId);

  if (!physicalClass) {
    return new Response("Not found", { status: 404 });
  }

  const query = rosterQueryFromSearchParams(new URL(request.url).searchParams);

  const [{ term }, roster] = await Promise.all([
    getAcademicContext(school.id),
    listClassRosterForExport(school.id, physicalClass.id, query),
  ]);

  const pdf = await buildStudentRosterPdf(roster.students, {
    schoolName: school.name,
    documentTitle: `${w.Class} Roster`,
    subtitle: `${physicalClass.name} · ${physicalClass.level}`,
    // The class's own year, which is not necessarily the school's current one.
    academicYearName: physicalClass.academicYear.name,
    termName: term?.name ?? null,
    filterSummary: rosterFilterSummary(query),
    total: roster.total,
    truncated: roster.truncated,
    generatedAt: new Date(),
    // Every row is this class; the heading says so once.
    showEnrolment: false,
  });

  const filename = `${slugify(school.name)}-${slugify(physicalClass.name)}-${
    new Date().toISOString().slice(0, 10)
  }.pdf`;

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.byteLength),
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
