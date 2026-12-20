import type { Metadata } from "next";

import { FinancesPanel } from "@/components/finance/finances-panel";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { getAccessibleSchools, requireSystemMonitor } from "@/lib/authz";
import { getFinanceOverview } from "@/lib/queries/finance";

export const metadata: Metadata = {
  title: "Finances",
};

export default async function SystemFinancesPage() {
  // The /system layout already refuses anyone but a System Monitor (404);
  // re-checked here so the page never depends on it.
  const user = await requireSystemMonitor();

  const [overview, schools] = await Promise.all([
    getFinanceOverview(),
    getAccessibleSchools(user),
  ]);

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[96rem] flex-1 space-y-4 px-4 py-8 md:px-6">
      <Breadcrumbs items={[{ label: "Schools", href: "/system" }, { label: "Finances" }]} />
      <FinancesPanel
        overview={overview}
        schools={schools.map((school) => ({ id: school.id, name: school.name }))}
      />
    </main>
  );
}
