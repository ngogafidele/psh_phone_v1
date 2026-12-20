import { getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { summaryTable, type SummaryRow } from "@/lib/excel/summary";
import { FEATURES } from "@/lib/features";
import { formatDate } from "@/lib/format";
import { getFeatureNav } from "@/lib/navigation";
import { getAcademicContext } from "@/lib/queries/academic";
import { getDashboardStats } from "@/lib/queries/dashboard";
import { wordingFor } from "@/lib/wording";

/**
 * The school dashboard as Excel, or as a PDF with `?format=pdf`
 * (2026-10-27): the year and term, then the figure on each feature card this
 * user is offered — the same cards the dashboard shows them, so staff get no
 * Messaging figures. Another school is a 404.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  const w = wordingFor(school);

  const [{ academicYear, term }, stats, nav] = await Promise.all([
    getAcademicContext(school.id),
    getDashboardStats(school.id),
    getFeatureNav(access),
  ]);

  const offered = new Set(
    FEATURES.filter((feature) => !nav.hidden.includes(feature.key)).map((feature) => feature.key),
  );

  const rows: SummaryRow[] = [
    { label: "Academic year", value: academicYear?.name ?? null },
    {
      label: "Term",
      value: term ? `${term.name} (${formatDate(term.startDate)} – ${formatDate(term.endDate)})` : null,
    },
    { label: "Students", value: stats.students },
    { label: w.Classes, value: stats.classes },
    ...(offered.has("staff") ? [{ label: "Staff", value: stats.staff }] : []),
    ...(offered.has("discipline")
      ? term
        ? [{ label: `Violations recorded in ${term.name}`, value: stats.disciplineRecordsThisTerm }]
        : [{ label: "Violations configured", value: stats.violations }]
      : []),
    ...(offered.has("studies") ? [{ label: `${w.Subjects} offered`, value: stats.subjects }] : []),
    ...(offered.has("messaging")
      ? [
          { label: "SMS left in the wallet", value: stats.smsWallet },
          ...(term ? [{ label: `SMS sent in ${term.name}`, value: stats.smsSentThisTerm }] : []),
        ]
      : []),
  ];

  return tableDownload(request, {
    school,
    title: "Dashboard",
    filename: ["dashboard"],
    tables: [downloadTable(summaryTable("Dashboard", rows))],
  });
}
