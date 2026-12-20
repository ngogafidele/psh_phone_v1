import { ClipboardList, Pencil, Plus, Receipt, ReceiptText, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";

import { CostDialog } from "@/components/finance/cost-dialog";
import { RemoveEntryButton } from "@/components/finance/remove-entry-button";
import { RevenueDialog } from "@/components/finance/revenue-dialog";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  categoryLabel,
  formatFrancs,
  isBudgetPeriod,
  monthlyEquivalent,
  periodFromKey,
  periodSlug,
  type Frequency,
} from "@/lib/finance";
import { formatDate } from "@/lib/format";
import type { FinanceOverview } from "@/lib/queries/finance";
import { cn } from "@/lib/utils";

const FREQUENCY_LABELS: Record<Frequency, string> = {
  ONE_TIME: "One-time",
  MONTHLY: "Monthly",
  YEARLY: "Yearly",
};

/** "YYYY-MM-DD" for a stored UTC-midnight date, as DateInput takes it. */
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

/**
 * The budget under an actual figure, and how they compare in words, not only
 * colour (SM-20): costs over the budget, revenue under the target.
 */
function Budgeted({
  actual,
  budget,
  kind,
}: {
  actual: number;
  budget: number | undefined;
  kind: "cost" | "revenue";
}) {
  if (budget === undefined) return null;

  const diff = actual - budget;
  const note =
    kind === "cost"
      ? diff > 0
        ? { text: `Over budget by ${formatFrancs(diff)}`, tone: "text-danger-strong" }
        : { text: "Within budget", tone: "text-muted-foreground" }
      : diff < 0
        ? { text: `Below target by ${formatFrancs(-diff)}`, tone: "text-warning-strong" }
        : { text: "Target met", tone: "text-success-strong" };

  return (
    <span className="block text-xs">
      <span className="text-muted-foreground">Budget {formatFrancs(budget)}</span>
      <span className={cn("block font-medium", note.tone)}>{note.text}</span>
    </span>
  );
}

function Net({ value }: { value: number }) {
  return (
    <span className={cn("tabular-nums", value < 0 ? "text-danger-strong" : value > 0 ? "text-success-strong" : undefined)}>
      {formatFrancs(value)}
    </span>
  );
}

type Overview = FinanceOverview;
type Year = Overview["summary"]["years"][number];
type Period = Year["periods"][number];
/** One row of the summary: a period, or a year's total. */
type SummaryRow = { kind: "period"; period: Period } | { kind: "year"; year: Year };
type Cost = Overview["costs"][number];
type Revenue = Overview["revenue"][number];

/**
 * The System Monitor's view of Prime Systems Hub's money (`/system/finances`): costs and revenue
 * per four-month period of the school year (Sep–Dec, Jan–Apr, May–Aug), each
 * year totalled, then every recorded cost and payment with Edit and Remove.
 * The grouping is worked out in `lib/finance.ts`; nothing grouped is stored.
 *
 * Every table is cards on a phone (SM-18), with Edit and Remove 44 px and
 * 8 px apart (SM-17).
 */
export function FinancesPanel({
  overview,
  schools,
}: {
  overview: FinanceOverview;
  schools: { id: string; name: string }[];
}) {
  const { summary, costs, revenue, budgets } = overview;
  const thisYear = summary.years[0] ?? null;

  const addCost = (
    <CostDialog
      trigger={
        <Button>
          <Plus /> Add cost
        </Button>
      }
    />
  );
  const addRevenue = (
    <RevenueDialog
      schools={schools}
      trigger={
        <Button variant="outline">
          <Plus /> Record revenue
        </Button>
      }
    />
  );

  const summaryRows: SummaryRow[] = summary.years.flatMap((year) => [
    ...year.periods.map((period) => ({ kind: "period" as const, period })),
    { kind: "year" as const, year },
  ]);

  const summaryColumns: ResponsiveColumn<SummaryRow>[] = [
    {
      key: "period",
      header: "Period",
      card: "title",
      cell: (row) => {
        if (row.kind === "year") return `Year ${row.year.label}`;

        const { period } = row;
        const budgetable = isBudgetPeriod(periodFromKey(period.key));

        return (
          <span className="md:pl-4">
            {budgetable ? (
              <Link
                href={`/system/finances/budgets/${periodSlug(periodFromKey(period.key))}`}
                className="relative z-10 font-medium text-primary underline-offset-4 hover:underline"
                title="Open this period's budget"
              >
                {period.label}
              </Link>
            ) : (
              period.label
            )}
            {period.isCurrent ? (
              <span className="ml-2 text-xs font-normal text-muted-foreground">(now)</span>
            ) : null}
          </span>
        );
      },
    },
    {
      key: "cost",
      header: "Costs",
      card: "detail",
      numeric: true,
      cell: (row) =>
        row.kind === "year" ? (
          formatFrancs(row.year.cost)
        ) : (
          <>
            {formatFrancs(row.period.cost)}
            <Budgeted actual={row.period.cost} budget={budgets.get(row.period.key)?.cost} kind="cost" />
          </>
        ),
    },
    {
      key: "revenue",
      header: "Revenue",
      card: "detail",
      numeric: true,
      cell: (row) =>
        row.kind === "year" ? (
          formatFrancs(row.year.revenue)
        ) : (
          <>
            {formatFrancs(row.period.revenue)}
            <Budgeted
              actual={row.period.revenue}
              budget={budgets.get(row.period.key)?.revenue}
              kind="revenue"
            />
          </>
        ),
    },
    {
      key: "net",
      header: "Net",
      card: "detail",
      numeric: true,
      cell: (row) => <Net value={row.kind === "year" ? row.year.net : row.period.net} />,
    },
  ];

  const costColumns: ResponsiveColumn<Cost>[] = [
    {
      key: "name",
      header: "Cost",
      card: "title",
      className: "whitespace-normal",
      cell: (cost) => (
        <>
          {cost.name}
          <span className="block text-xs font-normal text-muted-foreground">
            {categoryLabel(cost.category)}
            {cost.notes ? ` · ${cost.notes}` : ""}
          </span>
        </>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      card: "badge",
      numeric: true,
      cell: (cost) => {
        const perMonth = cost.frequency === "YEARLY" ? monthlyEquivalent(cost) : null;

        return (
          <span className="text-right">
            <span className="block font-semibold tabular-nums">{formatFrancs(cost.amount)}</span>
            <span className="block text-xs text-muted-foreground">
              {FREQUENCY_LABELS[cost.frequency]}
              {perMonth !== null ? ` · ${formatFrancs(perMonth)}/month` : ""}
            </span>
          </span>
        );
      },
    },
    {
      key: "when",
      header: "When",
      card: "meta",
      className: "text-sm whitespace-nowrap",
      cell: (cost) =>
        cost.frequency === "ONE_TIME"
          ? formatDate(cost.startDate)
          : `${formatDate(cost.startDate)} – ${cost.endDate ? formatDate(cost.endDate) : "ongoing"}`,
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      card: "actions",
      cell: (cost) => (
        <div className="flex gap-2 md:justify-end">
          <CostDialog
            existing={{
              id: cost.id,
              name: cost.name,
              amount: cost.amount,
              frequency: cost.frequency,
              category: cost.category,
              startDate: isoDay(cost.startDate),
              endDate: cost.endDate ? isoDay(cost.endDate) : null,
              notes: cost.notes,
            }}
            trigger={
              <Button variant="ghost" size="icon-sm" aria-label={`Edit ${cost.name}`}>
                <Pencil />
              </Button>
            }
          />
          <RemoveEntryButton kind="cost" id={cost.id} label={cost.name} />
        </div>
      ),
    },
  ];

  const revenueColumns: ResponsiveColumn<Revenue>[] = [
    {
      key: "for",
      header: "For",
      card: "title",
      className: "whitespace-normal",
      cell: (line) => (
        <>
          {line.description}
          <span className="block text-xs font-normal text-muted-foreground">
            {categoryLabel(line.category)}
            {line.school ? ` · ${line.school.name}` : ""}
          </span>
        </>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      card: "badge",
      numeric: true,
      cell: (line) => <span className="font-semibold tabular-nums">{formatFrancs(line.amount)}</span>,
    },
    {
      key: "received",
      header: "Received",
      card: "meta",
      className: "text-sm whitespace-nowrap",
      cell: (line) => (
        <>
          <span className="md:hidden">Received </span>
          {formatDate(line.receivedOn)}
        </>
      ),
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      card: "actions",
      cell: (line) => (
        <div className="flex gap-2 md:justify-end">
          <RevenueDialog
            schools={schools}
            existing={{
              id: line.id,
              amount: line.amount,
              receivedOn: isoDay(line.receivedOn),
              description: line.description,
              category: line.category,
              schoolId: line.school?.id ?? null,
            }}
            trigger={
              <Button variant="ghost" size="icon-sm" aria-label={`Edit ${line.description}`}>
                <Pencil />
              </Button>
            }
          />
          <RemoveEntryButton kind="revenue" id={line.id} label={`the payment "${line.description}"`} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finances"
        description="The system's costs and revenue by four-month period and school year, counted to date."
        actions={
          <>
            {/* The main action first: on a phone it is the first, widest button. */}
            {addCost}
            {addRevenue}
            <Button variant="outline" nativeButton={false} render={<Link href="/system/finances/budgets" />}>
              <ClipboardList /> Budgets
            </Button>
            <Button variant="outline" nativeButton={false} render={<Link href="/system/finances/invoices" />}>
              <ReceiptText /> Invoices
            </Button>
          </>
        }
      />

      {costs.length === 0 && revenue.length === 0 ? (
        <EmptyState
          title="No costs or revenue yet"
          description="Add what the system costs (one-time, monthly or yearly) and record what schools pay; they are grouped by period and year here."
          Icon={Wallet}
          action={addCost}
        />
      ) : (
        <>
          {thisYear ? (
            <StatGrid className="xl:grid-cols-3">
              <StatCard label={`Revenue, ${thisYear.label}`} value={formatFrancs(thisYear.revenue)} Icon={TrendingUp} tone="success" />
              <StatCard label={`Costs, ${thisYear.label}`} value={formatFrancs(thisYear.cost)} Icon={TrendingDown} tone="warning" />
              <StatCard
                label={`Net, ${thisYear.label}`}
                value={formatFrancs(thisYear.net)}
                hint="Revenue less costs"
                Icon={Wallet}
                tone={thisYear.net < 0 ? "danger" : "primary"}
              />
            </StatGrid>
          ) : null}

          <section aria-labelledby="finance-periods" className="space-y-3">
            <h2 id="finance-periods" className="text-lg font-semibold tracking-tight">
              By period
            </h2>
            <ResponsiveTable
              label="Costs and revenue by period"
              rows={summaryRows}
              columns={summaryColumns}
              rowKey={(row) => (row.kind === "year" ? `year-${row.year.startYear}` : String(row.period.key))}
              rowClassName={(row) =>
                row.kind === "year" ? "bg-muted/50 font-semibold md:bg-muted/50" : undefined
              }
              className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
            />
          </section>

          <div className="grid gap-6 xl:grid-cols-2">
            <section aria-labelledby="finance-costs" className="space-y-3">
              <h2 id="finance-costs" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                <TrendingDown className="size-4 text-muted-foreground" aria-hidden />
                Costs
              </h2>
              {costs.length === 0 ? (
                <Card className="px-4 py-6 text-sm text-muted-foreground">No costs recorded.</Card>
              ) : (
                <ResponsiveTable
                  label="Costs"
                  rows={costs}
                  columns={costColumns}
                  rowKey={(cost) => cost.id}
                  className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
                />
              )}
            </section>

            <section aria-labelledby="finance-revenue" className="space-y-3">
              <h2 id="finance-revenue" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                <Receipt className="size-4 text-muted-foreground" aria-hidden />
                Revenue
              </h2>
              {revenue.length === 0 ? (
                <Card className="px-4 py-6 text-sm text-muted-foreground">No revenue recorded.</Card>
              ) : (
                <ResponsiveTable
                  label="Revenue"
                  rows={revenue}
                  columns={revenueColumns}
                  rowKey={(line) => line.id}
                  className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
                />
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
