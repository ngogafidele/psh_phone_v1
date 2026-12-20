import { getSystemMonitor } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { budgetCategoryTable, budgetHistoryTable, budgetLinesTable, budgetSummaryTable } from "@/lib/excel/budget";
import { isBudgetPeriod, periodFromSlug } from "@/lib/finance";
import { getBudget } from "@/lib/queries/finance";

/**
 * One period's budget as Excel, or as a PDF with `?format=pdf` (stage 3,
 * 2026-11-16), from the same figures as the page. System Monitors only: a
 * Route Handler is not covered by the /system layout's guard, so it checks
 * for itself, and anyone else, signed out included, gets a 404. The company
 * stands in the letterhead where a school's export puts the school.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Prime Systems Hub, as the service agreement names it. No logo is kept for it. */
const COMPANY = { name: "Prime Systems Hub", location: "Kigali, Kacyiru", logoPublicId: null };

export async function GET(request: Request, context: { params: Promise<{ period: string }> }) {
  if (!(await getSystemMonitor())) {
    return new Response("Not found", { status: 404 });
  }

  const period = periodFromSlug((await context.params).period);
  if (!period || !isBudgetPeriod(period)) {
    return new Response("Not found", { status: 404 });
  }

  const view = await getBudget(period);

  return tableDownload(request, {
    school: COMPANY,
    title: `Budget, ${view.label}`,
    filename: ["budget", view.slug],
    tables: [
      downloadTable(budgetSummaryTable(view)),
      downloadTable(budgetCategoryTable(view, "COST")),
      downloadTable(budgetCategoryTable(view, "REVENUE")),
      downloadTable(budgetLinesTable(view)),
      downloadTable(budgetHistoryTable(view)),
    ],
  });
}
