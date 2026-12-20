import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { wordingFor } from "@/lib/wording";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { classesTable } from "@/lib/excel/classes";
import { levelRows, studiesLevelsTable, tradesTable } from "@/lib/excel/studies";
import { getAcademicContext } from "@/lib/queries/academic";
import { listClassesWithCounts } from "@/lib/queries/students";
import { listLevelSummaries, listTrades } from "@/lib/queries/studies";
import { getPassLines } from "@/lib/queries/tvet";
import { levelOrder } from "@/lib/studies";

/**
 * The Studies page as Excel, or as a PDF with `?format=pdf` (2026-10-27): the
 * levels with their subject counts, then this year's classes in level order;
 * a TVET school's trades and pass lines between them (2026-12-09).
 * Every member, as the page is; the Studies switch is checked here, since no
 * layout covers a Route Handler.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string }> },
) {
  const { schoolId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "studies"))) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const w = wordingFor(school);

  const [summaries, classes, { academicYear }] = await Promise.all([
    listLevelSummaries(school),
    listClassesWithCounts(school.id),
    getAcademicContext(school.id),
  ]);
  const [trades, passLines] = w.isTvet
    ? await Promise.all([
        listTrades(school.id, academicYear?.id ?? null),
        academicYear ? getPassLines(school.id, academicYear.id) : null,
      ])
    : [[], null];
  const inLevelOrder = levelOrder(school);
  const sortedClasses = [...classes].sort(
    (a, b) => inLevelOrder(a.level, b.level) || a.name.localeCompare(b.name),
  );

  return tableDownload(request, {
    school,
    title: "Studies",
    filename: ["studies"],
    tables: [
      downloadTable(studiesLevelsTable(levelRows(school, summaries), w)),
      ...(w.isTvet
        ? [downloadTable(tradesTable(trades, { academicYearName: academicYear?.name ?? null, passLines }))]
        : []),
      downloadTable(classesTable(sortedClasses, { academicYearName: academicYear?.name ?? null, wording: w })),
    ],
  });
}
