import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { teacherTimetableSheet, uniqueSheetNames } from "@/lib/excel/timetable";
import { formatDateTime } from "@/lib/format";
import { getYearTeacherTimetables } from "@/lib/queries/timetable";
import { wordingFor } from "@/lib/wording";

/**
 * Every teacher's week this academic year in one file (Timetable, stage 3,
 * 2026-12-06): one table per teacher with a lesson, in name order, a sheet
 * each in Excel; as Excel or as a PDF with `?format=pdf`. Every member.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ schoolId: string }> }) {
  const { schoolId } = await context.params;
  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "timetable"))) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const { academicYear, teachers } = await getYearTeacherTimetables(school.id);

  if (!academicYear) {
    return new Response("Not found", { status: 404 });
  }

  const generated = formatDateTime(new Date());
  const wording = wordingFor(school);
  const sheetNames = uniqueSheetNames(teachers.map((teacher) => teacher.name));

  return tableDownload(request, {
    school,
    title: "Teacher timetables",
    filename: ["teacher timetables", academicYear.name],
    tables:
      teachers.length === 0
        ? [
            downloadTable(
              teacherTimetableSheet({
                sheetName: "Teacher timetables",
                teacherName: "Teachers",
                position: "Every teacher",
                academicYearName: academicYear.name,
                lessons: [],
                generated,
                wording,
              }),
            ),
          ]
        : teachers.map((teacher, index) =>
            downloadTable(
              teacherTimetableSheet({
                sheetName: sheetNames[index],
                teacherName: teacher.name,
                position: teacher.position,
                academicYearName: academicYear.name,
                lessons: teacher.lessons,
                generated,
                wording,
              }),
            ),
          ),
  });
}
