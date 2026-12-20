import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { teacherTimetableSheet } from "@/lib/excel/timetable";
import { formatDateTime } from "@/lib/format";
import { getTeacherTimetable } from "@/lib/queries/timetable";
import { wordingFor } from "@/lib/wording";

/**
 * A teacher's week this academic year as Excel, or as a PDF with
 * `?format=pdf` (Timetable, stage 3, 2026-12-06): a row per lesson, by day
 * and time. Same gate as the page, for every member; another school's staff
 * member, a deleted one, or a school with no academic year is a 404. Leave is
 * never in it.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; staffMemberId: string }> },
) {
  const { schoolId, staffMemberId } = await context.params;
  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "timetable"))) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const data = await getTeacherTimetable(school.id, staffMemberId);

  if (!data?.academicYear) {
    return new Response("Not found", { status: 404 });
  }

  return tableDownload(request, {
    school,
    title: "Teacher timetable",
    filename: [data.teacher.name, "timetable", data.academicYear.name],
    tables: [
      downloadTable(
        teacherTimetableSheet({
          teacherName: data.teacher.name,
          position: data.teacher.position,
          academicYearName: data.academicYear.name,
          lessons: data.lessons,
          generated: formatDateTime(new Date()),
          wording: wordingFor(school),
        }),
      ),
    ],
  });
}
