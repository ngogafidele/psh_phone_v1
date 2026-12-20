import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BudgetPanel } from "@/components/finance/budget-panel";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { getAccessibleSchools, requireSystemMonitor } from "@/lib/authz";
import { isBudgetPeriod, periodFromSlug, periodLabel } from "@/lib/finance";
import { getBudget } from "@/lib/queries/finance";

export async function generateMetadata({ params }: PageProps<"/system/finances/budgets/[period]">): Promise<Metadata> {
  const period = periodFromSlug((await params).period);
  return { title: period ? `Budget, ${periodLabel(period.startYear, period.part)}` : "Budget" };
}

/**
 * One four-month period's budget beside its actual figures (2026-11-16).
 * System Monitors only: the /system layout refuses anyone else (404), and
 * the page checks again. A period that cannot be budgeted (before Sep-Dec
 * 2026, or more than a year ahead) is a 404.
 */
export default async function BudgetPage({ params }: PageProps<"/system/finances/budgets/[period]">) {
  const user = await requireSystemMonitor();
  const period = periodFromSlug((await params).period);
  if (!period || !isBudgetPeriod(period)) notFound();

  const [view, schools] = await Promise.all([getBudget(period), getAccessibleSchools(user)]);

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[96rem] flex-1 space-y-4 px-4 py-8 md:px-6">
      <Breadcrumbs
        items={[
          { label: "Schools", href: "/system" },
          { label: "Finances", href: "/system/finances" },
          { label: `Budget, ${view.label}` },
        ]}
      />
      <BudgetPanel view={view} schools={schools.map((school) => ({ id: school.id, name: school.name }))} />
    </main>
  );
}
