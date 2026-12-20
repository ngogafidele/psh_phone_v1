import { buildStudentRosterPdf } from "@/lib/pdf/student-roster";
import { getSchoolAccess } from "@/lib/authz";
import { getAcademicContext } from "@/lib/queries/academic";
import {
  rosterFilterSummary,
  rosterQueryFromSearchParams,
} from "@/lib/queries/roster-params";
import { listSchoolRosterForExport } from "@/lib/queries/students";

/**
 * The student roster as a downloadable PDF.
 *
 * A Route Handler rather than a Server Action: the browser has to *navigate* to
 * this to get a save dialog, and an action returning bytes would mean
 * base64-ing a document through the RSC payload to rebuild it as a Blob.
 *
 * It re-runs `getSchoolAccess` exactly as the page does, and answers 404 rather
 * than 403 for another school — a download URL is as reachable as any page, and
 * must not become the one place that confirms a school exists. Filters arrive
 * as the same query parameters the page uses, so "download" means "download
 * what I am looking at". The Excel twin is `../export/route.ts`.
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
      .replace(/^-+|-+$/g, "") || "school"
  );
}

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
  const query = rosterQueryFromSearchParams(new URL(request.url).searchParams);

  const [{ academicYear, term }, roster] = await Promise.all([
    getAcademicContext(school.id),
    // The server-resolved school, never the id from the URL.
    listSchoolRosterForExport(school.id, query),
  ]);

  const pdf = await buildStudentRosterPdf(roster.students, {
    schoolName: school.name,
    documentTitle: "Student Roster",
    academicYearName: academicYear?.name ?? null,
    termName: term?.name ?? null,
    filterSummary: rosterFilterSummary(query),
    total: roster.total,
    truncated: roster.truncated,
    generatedAt: new Date(),
  });

  const filename = `${slugify(school.name)}-students-${
    new Date().toISOString().slice(0, 10)
  }.pdf`;

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.byteLength),
      "Content-Disposition": `attachment; filename="${filename}"`,
      // A roster changes as students are enrolled; never serve a stale copy.
      "Cache-Control": "no-store",
    },
  });
}
