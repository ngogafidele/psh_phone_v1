import { ChevronLeft, ChevronRight, Pencil, Plus, Receipt, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";

import { BudgetHistoryDialog } from "@/components/finance/budget-history-dialog";
import { CopyBudgetButton } from "@/components/finance/copy-budget-button";
import { DownloadMenu } from "@/components/shared/download-menu";
import { BudgetLineDialog } from "@/components/finance/budget-line-dialog";
import { RemoveEntryButton } from "@/components/finance/remove-entry-button";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { categoryLabel, formatFrancs, PERIOD_MONTHS, type BudgetComparison, type Pace } from "@/lib/finance";
import { formatDate } from "@/lib/format";
import type { BudgetLineRow, BudgetView } from "@/lib/queries/finance";
import { cn } from "@/lib/utils";

type Kind = "COST" | "REVENUE";
type School = { id: string; name: string };

const TIMING_NOTES = {
  future: "This period has not started: actual figures appear as its months come.",
  current: "Actual figures are counted to date, as on the Finances page.",
  past: "This period has ended. Its budget can still be changed, and every change is kept in History.",
} as const;

/** How far actual has gone against budgeted, as a thin bar. */
function UsedBar({ percent, over }: { percent: number | null; over: boolean }) {
  if (percent === null) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className="flex items-center justify-end gap-2">
      <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-muted sm:block" aria-hidden>
        <span
          className={cn("block h-full rounded-full", over ? "bg-danger" : "bg-primary")}
          style={{ width: `${Math.min(percent, 100)}%` }}
        />
      </span>
      <span className={cn("tabular-nums", over ? "font-medium text-danger-strong" : undefined)}>{percent}%</span>
    </span>
  );
}

/**
 * Spending ahead of the months gone by, before it is over budget: amber, with
 * where the rate so far leads by the period's end.
 */
function AheadOfPace({ pace }: { pace: Pace | null }) {
  if (!pace?.ahead) return null;
  return (
    <span className="mt-0.5 block text-xs font-medium text-warning-strong" title="At the rate so far, by the end of the period">
      Ahead of pace · on course for {formatFrancs(pace.projected)}
    </span>
  );
}

/**
 * Budgeted less actual, worded for the kind: a cost past its budget is "over"
 * (bad), revenue past its plan is "above plan" (good).
 */
function Remaining({ value, kind }: { value: number; kind: Kind }) {
  if (value >= 0) return <span className="tabular-nums">{formatFrancs(value)}</span>;
  return kind === "COST" ? (
    <span className="font-medium text-danger-strong tabular-nums">Over by {formatFrancs(-value)}</span>
  ) : (
    <span className="font-medium text-success-strong tabular-nums">Above plan by {formatFrancs(-value)}</span>
  );
}

function LineActions({
  line,
  kind,
  view,
  schools,
}: {
  line: BudgetLineRow;
  kind: Kind;
  view: BudgetView;
  schools: School[];
}) {
  return (
    <div className="flex gap-2 md:justify-end">
      <BudgetLineDialog
        period={view.slug}
        periodLabel={view.label}
        kind={kind}
        schools={schools}
        existing={{
          id: line.id,
          category: line.category,
          description: line.description,
          amount: line.amount,
          schoolId: line.school?.id ?? null,
        }}
        trigger={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Edit ${line.description ?? categoryLabel(line.category)}`}
          >
            <Pencil />
          </Button>
        }
      />
      <RemoveEntryButton
        kind="budgetLine"
        id={line.id}
        label={line.description ?? `the ${categoryLabel(line.category)} line`}
      />
    </div>
  );
}

function BudgetTable({
  kind,
  comparison,
  view,
  schools,
}: {
  kind: Kind;
  comparison: BudgetComparison<BudgetLineRow>;
  view: BudgetView;
  schools: School[];
}) {
  const isCost = kind === "COST";
  const addButton = (
    <BudgetLineDialog
      period={view.slug}
      periodLabel={view.label}
      kind={kind}
      schools={schools}
      trigger={
        <Button variant="outline" size="sm">
          <Plus /> {isCost ? "Plan a cost" : "Expect revenue"}
        </Button>
      }
    />
  );

  return (
    <Card className="gap-0 py-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          {isCost ? (
            <TrendingDown className="size-4 text-muted-foreground" aria-hidden />
          ) : (
            <Receipt className="size-4 text-muted-foreground" aria-hidden />
          )}
          <h2 className="text-base font-semibold tracking-tight">{isCost ? "Costs" : "Revenue"}</h2>
        </div>
        {addButton}
      </div>

      {comparison.rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">
          {isCost ? "No costs planned or spent in this period yet." : "No revenue expected or received in this period yet."}
        </p>
      ) : (
        <>
        {/* On a phone, one block per category with its lines beneath (SM-18). */}
        <ul className="divide-y divide-border md:hidden">
          {comparison.rows.map((row) => {
            const over = isCost && row.budgeted > 0 && row.actual > row.budgeted;

            return (
              <li key={row.category} className="space-y-2 px-4 py-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold">
                    {row.label}
                    {row.budgeted === 0 ? (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">Not budgeted</span>
                    ) : null}
                  </p>
                  <UsedBar percent={row.percent} over={over} />
                </div>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                  <dt className="text-muted-foreground">Budgeted</dt>
                  <dd className="text-right tabular-nums">{row.budgeted > 0 ? formatFrancs(row.budgeted) : "—"}</dd>
                  <dt className="text-muted-foreground">{isCost ? "Spent" : "Received"}</dt>
                  <dd className="text-right tabular-nums">{formatFrancs(row.actual)}</dd>
                  <dt className="text-muted-foreground">{isCost ? "Remaining" : "Still to come"}</dt>
                  <dd className="text-right">
                    <Remaining value={row.remaining} kind={kind} />
                  </dd>
                </dl>
                <AheadOfPace pace={row.pace} />
                {row.lines.length > 0 ? (
                  <ul className="space-y-2 border-l-2 border-border pl-3">
                    {row.lines.map((line) => (
                      <li key={line.id} className="space-y-1">
                        <div className="flex items-start justify-between gap-3">
                          <span className="min-w-0">
                            <span className="block break-words">{line.description ?? categoryLabel(line.category)}</span>
                            {line.school ? (
                              <span className="block text-xs text-muted-foreground">{line.school.name}</span>
                            ) : null}
                          </span>
                          <span className="shrink-0 tabular-nums">{formatFrancs(line.amount)}</span>
                        </div>
                        <LineActions line={line} kind={kind} view={view} schools={schools} />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
          <li className="space-y-1 bg-muted/40 px-4 py-3 text-sm font-semibold">
            <div className="flex justify-between gap-3">
              <span>Total budgeted</span>
              <span className="tabular-nums">{formatFrancs(comparison.budgeted)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span>{isCost ? "Spent" : "Received"}</span>
              <span className="tabular-nums">{formatFrancs(comparison.actual)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span>{isCost ? "Remaining" : "Still to come"}</span>
              <Remaining value={comparison.remaining} kind={kind} />
            </div>
          </li>
        </ul>

        <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Budgeted</TableHead>
              <TableHead className="text-right">{isCost ? "Spent" : "Received"}</TableHead>
              <TableHead className="text-right">{isCost ? "Remaining" : "Still to come"}</TableHead>
              <TableHead className="text-right">{isCost ? "Used" : "Received"}</TableHead>
              <TableHead className="w-20">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {comparison.rows.map((row) => {
              const over = isCost && row.budgeted > 0 && row.actual > row.budgeted;

              return (
                <Fragment key={row.category}>
                  <TableRow className="bg-muted/30">
                    <TableCell className="font-medium">
                      {row.label}
                      {row.budgeted === 0 ? (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">Not budgeted</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {row.budgeted > 0 ? formatFrancs(row.budgeted) : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatFrancs(row.actual)}</TableCell>
                    <TableCell className="text-right">
                      <Remaining value={row.remaining} kind={kind} />
                    </TableCell>
                    <TableCell className="text-right">
                      <UsedBar percent={row.percent} over={over} />
                      <AheadOfPace pace={row.pace} />
                    </TableCell>
                    <TableCell />
                  </TableRow>

                  {row.lines.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell className="pl-8 whitespace-normal text-sm">
                        <span className="block">{line.description ?? categoryLabel(line.category)}</span>
                        {line.school ? <span className="block text-xs text-muted-foreground">{line.school.name}</span> : null}
                      </TableCell>
                      <TableCell className="text-right text-sm tabular-nums">{formatFrancs(line.amount)}</TableCell>
                      <TableCell colSpan={3} />
                      <TableCell>
                        <LineActions line={line} kind={kind} view={view} schools={schools} />
                      </TableCell>
                    </TableRow>
                  ))}
                </Fragment>
              );
            })}

            <TableRow className="border-t-2 font-semibold">
              <TableCell>Total</TableCell>
              <TableCell className="text-right tabular-nums">{formatFrancs(comparison.budgeted)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatFrancs(comparison.actual)}</TableCell>
              <TableCell className="text-right">
                <Remaining value={comparison.remaining} kind={kind} />
              </TableCell>
              <TableCell className="text-right">
                <UsedBar percent={comparison.percent} over={isCost && comparison.budgeted > 0 && comparison.actual > comparison.budgeted} />
                <AheadOfPace pace={comparison.pace} />
              </TableCell>
              <TableCell />
            </TableRow>
          </TableBody>
        </Table>
        </div>
        </>
      )}
    </Card>
  );
}

/**
 * One period's budget (`/system/finances/budgets/[period]`): planned costs and
 * expected revenue line by line, beside what was actually spent and received,
 * category by category. Actual figures come from the costs and payments on the
 * Finances page and are counted the same way; nothing compared is stored.
 */
export function BudgetPanel({ view, schools }: { view: BudgetView; schools: School[] }) {
  const { costs, revenue } = view;
  const plannedNet = revenue.budgeted - costs.budgeted;
  const actualNet = revenue.actual - costs.actual;
  const costsOver = costs.budgeted > 0 && costs.actual > costs.budgeted;
  const share = (part: { percent: number | null; budgeted: number }, word: string) =>
    part.budgeted > 0 ? `of ${formatFrancs(part.budgeted)} ${word} · ${part.percent}%` : `Nothing ${word} yet`;
  const costsAhead = costs.pace?.ahead ?? false;
  // In the current period, say how far through it is, so "on pace" has a measure.
  const progress =
    view.elapsed === null
      ? ""
      : ` Month ${view.elapsed} of ${PERIOD_MONTHS}: about ${Math.round((view.elapsed / PERIOD_MONTHS) * 100)}% of a cost budget used is on pace.`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Budget, ${view.label}`}
        description={`${formatDate(view.start)} – ${formatDate(view.end)}. ${TIMING_NOTES[view.timing]}${progress}`}
        actions={
          <>
            {view.previous ? (
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={`/system/finances/budgets/${view.previous.slug}`} />}
              >
                <ChevronLeft /> {view.previous.label}
              </Button>
            ) : null}
            {view.next ? (
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={`/system/finances/budgets/${view.next.slug}`} />}
              >
                {view.next.label} <ChevronRight />
              </Button>
            ) : null}
            {view.copySource ? (
              <CopyBudgetButton period={view.slug} periodLabel={view.label} source={view.copySource} />
            ) : null}
            <BudgetHistoryDialog periodLabel={view.label} history={view.history} />
            <DownloadMenu
              pdf={`/system/finances/budgets/${view.slug}/export?format=pdf`}
              excel={`/system/finances/budgets/${view.slug}/export`}
            />
          </>
        }
      />

      <StatGrid className="xl:grid-cols-3">
        <StatCard
          label="Spent"
          value={formatFrancs(costs.actual)}
          hint={costsAhead ? `Ahead of pace · on course for ${formatFrancs(costs.pace!.projected)}` : share(costs, "budgeted")}
          Icon={TrendingDown}
          tone={costsOver ? "danger" : "warning"}
        />
        <StatCard
          label="Received"
          value={formatFrancs(revenue.actual)}
          hint={share(revenue, "expected")}
          Icon={TrendingUp}
          tone="success"
        />
        <StatCard
          label="Net"
          value={formatFrancs(actualNet)}
          hint={`Planned ${formatFrancs(plannedNet)}`}
          Icon={Wallet}
          tone={actualNet < 0 ? "danger" : "primary"}
        />
      </StatGrid>

      <div className="grid gap-4 2xl:grid-cols-2">
        <BudgetTable kind="COST" comparison={costs} view={view} schools={schools} />
        <BudgetTable kind="REVENUE" comparison={revenue} view={view} schools={schools} />
      </div>
    </div>
  );
}
