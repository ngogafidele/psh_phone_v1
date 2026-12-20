import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { classDisciplineTable, expelledFromClassTable } from "@/lib/excel/discipline";
import { getAcademicContext } from "@/lib/queries/academic";
import {
  averagePoints,
  findDisciplineClass,
  getClassDisciplineRoster,
  getDisciplineSettings,
  latestDecisionPoints,
  listExpelledFromClass,
  openProposals,
} from "@/lib/queries/discipline";
import { wordingFor } from "@/lib/wording";

/**
 * A class's discipline standing for the current term, as Excel, or as a PDF
 * with `?format=pdf`. Same gate as
 * the page: another school's class, or a school with no current term, is a 404.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; classId: string }> },
) {
  const { schoolId, classId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "discipline"))) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const w = wordingFor(school);

  const [entry, { term }] = await Promise.all([
    findDisciplineClass(school.id, classId),
    getAcademicContext(school.id),
  ]);

  if (!entry || !term) {
    return new Response("Not found", { status: 404 });
  }

  const [roster, { redLine }, expelled] = await Promise.all([
    getClassDisciplineRoster(school.id, entry.id, term.id),
    getDisciplineSettings(school.id),
    listExpelledFromClass(school.id, entry.id),
  ]);
  const ids = roster.map((student) => student.id);
  const [decided, proposals] = await Promise.all([
    latestDecisionPoints(school.id, term.id, ids),
    openProposals(school.id, term.id, ids),
  ]);

  return tableDownload(request, {
    school,
    title: `${w.Class} Discipline`,
    filename: [entry.name, "discipline", term.name],
    tables: [
      downloadTable(
        classDisciplineTable(roster, {
          className: entry.name,
          level: entry.level,
          termName: term.name,
          average: averagePoints(roster),
          redLine,
          decided,
          openProposals: new Map([...proposals].map(([id, list]) => [id, list.length])),
          generatedAt: new Date(),
          wording: w,
        }),
      ),
      // Below the roster, as on the page (2026-11-28).
      ...(expelled.length > 0 ? [downloadTable(expelledFromClassTable(expelled, entry.name, w))] : []),
    ],
  });
}
