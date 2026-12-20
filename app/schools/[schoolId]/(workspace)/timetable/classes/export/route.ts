import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { classTimetableSheet, uniqueSheetNames } from "@/lib/excel/timetable";
import { formatDateTime } from "@/lib/format";
import { getYearClassTimetables } from "@/lib/queries/timetable";
import { wordingFor } from "@/lib/wording";

/**
 * Every class's week this academic year in one file (Timetable, stage 3,
 * 2026-12-06): one table per class in level order, a sheet each in Excel, as
 * Excel or as a PDF with `?format=pdf`. Every member. Classes with no bell
 * schedule are left out; with none at all, the file says so.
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
  const w = wordingFor(school);
  const { academicYear, classes } = await getYearClassTimetables(school);

  if (!academicYear) {
    return new Response("Not found", { status: 404 });
  }

  const generated = formatDateTime(new Date());
  const sheetNames = uniqueSheetNames(classes.map((entry) => entry.name));

  return tableDownload(request, {
    school,
    title: `${w.Class} timetables`,
    filename: [`${w.class} timetables`, academicYear.name],
    tables:
      classes.length === 0
        ? [
            downloadTable({
              name: `${w.Class} timetables`,
              title: `${w.Class} timetables`,
              meta: [academicYear.name, `Generated ${generated}`],
              columns: [{ header: w.Class, width: 20, value: () => null }],
              rows: [],
              footnote: `No ${w.class} has a bell schedule to lay its lessons on yet.`,
            }),
          ]
        : classes.map((entry, index) =>
            downloadTable(
              classTimetableSheet({
                sheetName: sheetNames[index],
                className: entry.name,
                level: entry.level,
                academicYearName: academicYear.name,
                plan: entry.plan,
                lessons: entry.lessons,
                generated,
              }),
            ),
          ),
  });
}
