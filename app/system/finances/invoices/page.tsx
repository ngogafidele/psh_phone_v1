import type { Metadata } from "next";

import { InvoicesPanel } from "@/components/finance/invoices-panel";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { requireSystemMonitor } from "@/lib/authz";
import { kigaliIsoDate } from "@/lib/format";
import {
  getInvoiceFormOptions,
  INVOICE_STATUS_FILTERS,
  listInvoices,
  type InvoiceStatusFilter,
} from "@/lib/queries/invoices";

export const metadata: Metadata = {
  title: "Invoices",
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * The invoices Prime Systems Hub gives schools (2026-12-02). System Monitors
 * only: the /system layout refuses anyone else (404), and the page checks
 * again. `?school=` and `?status=` filter the list; anything unknown is
 * ignored rather than refused.
 */
export default async function InvoicesPage({ searchParams }: PageProps<"/system/finances/invoices">) {
  await requireSystemMonitor();

  const params = await searchParams;
  const rawStatus = first(params.status);
  const status = INVOICE_STATUS_FILTERS.includes(rawStatus as InvoiceStatusFilter)
    ? (rawStatus as InvoiceStatusFilter)
    : undefined;

  const options = await getInvoiceFormOptions();
  const rawSchool = first(params.school);
  const schoolId = options.schools.some((school) => school.id === rawSchool) ? rawSchool : undefined;

  const list = await listInvoices({ schoolId, status });

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[96rem] flex-1 space-y-4 px-4 py-8 md:px-6">
      <Breadcrumbs
        items={[
          { label: "Schools", href: "/system" },
          { label: "Finances", href: "/system/finances" },
          { label: "Invoices" },
        ]}
      />
      <InvoicesPanel
        list={list}
        schools={options.schools}
        termsBySchool={options.termsBySchool}
        today={kigaliIsoDate()}
        filter={{ schoolId, status }}
      />
    </main>
  );
}
