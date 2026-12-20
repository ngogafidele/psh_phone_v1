import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { belowRedLineTable, disciplineClassesTable } from "@/lib/excel/discipline";
import { summaryTable } from "@/lib/excel/summary";
import { getDisciplineDashboard } from "@/lib/queries/discipline";
import { wordingFor } from "@/lib/wording";

/**
 * The Discipline dashboard as Excel, or as a PDF with `?format=pdf`
 * (2026-10-27): the term's figures, then each class's average. Every member,
 * as the page is; a switched-off Discipline is a 404.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string }> },
) {
  const { schoolId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "discipline"))) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const w = wordingFor(school);
  const dashboard = await getDisciplineDashboard(school.id);
  const { redLine } = dashboard;

  return tableDownload(request, {
    school,
    title: "Discipline",
    filename: ["discipline", ...(dashboard.termName ? [dashboard.termName] : [])],
    tables: [
      downloadTable(
        summaryTable(
          "Discipline Summary",
          [
            { label: "Total students", value: dashboard.totalStudents },
            {
              label: "Average discipline points",
              value:
                dashboard.averagePoints === null
                  ? null
                  : `${dashboard.averagePoints} / ${DISCIPLINE_STARTING_POINTS}`,
            },
            { label: "Violations recorded this term", value: dashboard.totalViolations },
            { label: "Students with deductions", value: dashboard.studentsWithDeductions },
            // The red line and decisions (2026-11-28), as the page shows them.
            ...(redLine !== null
              ? [
                  { label: "Red line", value: `${redLine} / ${DISCIPLINE_STARTING_POINTS}` },
                  {
                    label: "Students below the red line",
                    value: dashboard.belowRedLine.filter((student) => student.below).length,
                  },
                ]
              : []),
            ...(redLine !== null || dashboard.belowRedLine.length > 0
              ? [
                  {
                    label: "Students needing a decision",
                    value: dashboard.belowRedLine.filter(
                      (student) => student.standing === "needs-decision",
                    ).length,
                  },
                ]
              : []),
          ],
          [
            dashboard.termName
              ? `${dashboard.termName}. Every student starts the term on ${DISCIPLINE_STARTING_POINTS} points.`
              : "No term is currently set for this school.",
          ],
        ),
      ),
      ...((redLine !== null || dashboard.belowRedLine.length > 0) && dashboard.termName
        ? [downloadTable(belowRedLineTable(dashboard, w))]
        : []),
      downloadTable(disciplineClassesTable(dashboard, w)),
    ],
  });
}
