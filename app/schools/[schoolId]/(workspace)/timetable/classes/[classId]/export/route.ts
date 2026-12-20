import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { classTimetableSheet } from "@/lib/excel/timetable";
import { formatDateTime } from "@/lib/format";
import { getClassTimetable } from "@/lib/queries/timetable";
import { wordingFor } from "@/lib/wording";

/**
 * A class's week as Excel, or as a PDF with `?format=pdf` (Timetable, stage 3,
 * 2026-12-06): a row per period and break, a column per teaching day. Same
 * gate as the page, for every member; another school's class, or a class
 * with no bell schedule to lay it out on, is a 404.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; classId: string }> },
) {
  const { schoolId, classId } = await context.params;
  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "timetable"))) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const data = await getClassTimetable(school, classId);

  if (!data?.plan) {
    return new Response("Not found", { status: 404 });
  }

  return tableDownload(request, {
    school,
    title: `${wordingFor(school).Class} timetable`,
    filename: [data.class.name, "timetable", data.class.academicYearName],
    tables: [
      downloadTable(
        classTimetableSheet({
          className: data.class.name,
          level: data.class.level,
          academicYearName: data.class.academicYearName,
          plan: data.plan,
          lessons: data.lessons,
          generated: formatDateTime(new Date()),
        }),
      ),
    ],
  });
}
