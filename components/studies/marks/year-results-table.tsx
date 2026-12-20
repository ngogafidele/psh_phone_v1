import Link from "next/link";

import { TurnedLabel } from "@/components/studies/marks/turned-label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/format";
import type { ClassYear } from "@/lib/queries/tvet";

/**
 * A TVET level's year: each learner's annual average in every module assessed
 * this year, marked Not Yet Competent where the decision is NYC, then the year
 * total over the weights assessed, the %, and the annual position. Laid out as
 * the term results table is: the name stays in view while the modules scroll.
 */
export function YearResultsTable({
  classYear,
  caption,
  moduleHref,
}: {
  classYear: ClassYear;
  caption: string;
  moduleHref: (moduleId: string) => string;
}) {
  const modules = classYear.modules.filter((module) => module.assessed);
  const possible = modules.reduce((sum, module) => sum + module.weight, 0);
  const ordered = [...classYear.rows].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity));

  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-border">
      <Table
        aria-label={caption}
        containerClassName="max-h-[calc(100dvh-10rem)] overflow-auto overscroll-contain print:max-h-none"
        className="border-separate border-spacing-0"
      >
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="sticky top-0 z-20 hidden w-12 border-b border-border bg-card text-right md:table-cell">
              Pos.
            </TableHead>
            <TableHead className="sticky top-0 left-0 z-30 w-[44vw] min-w-28 max-w-60 border-b border-r border-border bg-card shadow-[1px_0_0_var(--border)] md:w-auto md:min-w-48">
              Learner
            </TableHead>
            {modules.map((module) => (
              <TableHead
                key={module.id}
                className="sticky top-0 z-20 h-auto border-b border-border bg-card py-1.5 text-center align-bottom"
              >
                {/* The module's name, written vertically (2026-12-17). */}
                <TurnedLabel>
                  <Link
                    href={moduleHref(module.id)}
                    className="rounded outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    title={`${module.code ? `${module.code} ` : ""}${module.name} · pass line ${module.passLine}%`}
                  >
                    {module.name}
                  </Link>
                </TurnedLabel>
                <span className="block text-xs font-normal text-muted-foreground">/ {formatNumber(module.weight)}</span>
              </TableHead>
            ))}
            <TableHead className="sticky top-0 z-20 border-b border-border bg-muted text-right align-bottom">
              Total
              <span className="block text-xs font-normal text-muted-foreground">/ {formatNumber(possible)}</span>
            </TableHead>
            <TableHead className="sticky top-0 z-20 border-b border-border bg-muted text-right align-bottom">%</TableHead>
            <TableHead className="sticky top-0 z-20 border-b border-border bg-muted text-right align-bottom">NYC</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ordered.map((row) => (
            <TableRow key={row.student.id} className="hover:bg-transparent">
              <TableCell className="hidden border-b border-border text-right font-semibold tabular-nums md:table-cell">
                {row.position ?? <span className="font-normal text-muted-foreground">—</span>}
              </TableCell>
              <TableCell className="sticky left-0 z-10 w-[44vw] min-w-28 max-w-60 border-b border-r border-border bg-card whitespace-normal shadow-[1px_0_0_var(--border)] md:w-auto md:min-w-48">
                <span className="block leading-snug font-medium break-words">{row.student.name}</span>
                <span className="block text-sm font-semibold tabular-nums md:hidden">
                  {row.year.percentage === null ? (
                    <span className="font-normal text-muted-foreground">Not complete</span>
                  ) : (
                    <>
                      {formatNumber(row.year.percentage)}%
                      {row.position ? (
                        <span className="font-normal text-muted-foreground"> · Pos. {formatNumber(row.position)}</span>
                      ) : null}
                    </>
                  )}
                </span>
                <span className="block text-xs font-medium text-muted-foreground">
                  <span className="hidden font-mono font-normal md:inline">{row.student.studentNumber}</span>
                  {row.year.incomplete > 0 ? (
                    <span className="md:before:content-['_·_']">
                      {formatNumber(row.year.incomplete)} {row.year.incomplete === 1 ? "module" : "modules"} incomplete
                    </span>
                  ) : null}
                </span>
              </TableCell>
              {modules.map((module) => {
                const cell = row.cells[module.id];

                return (
                  <TableCell key={module.id} className="border-b border-border text-right tabular-nums">
                    {cell?.year.average == null ? (
                      <span className="text-xs font-medium text-muted-foreground">{cell ? "No mark" : "—"}</span>
                    ) : (
                      <>
                        <span className={cell.decision === "NYC" ? "font-semibold text-destructive" : undefined}>
                          {formatNumber(cell.year.average)}
                        </span>
                        {cell.decision === "NYC" || cell.reassessment !== null || cell.year.provisional ? (
                          <span className="block text-xs font-medium text-muted-foreground">
                            {[
                              cell.decision === "NYC" ? "NYC" : null,
                              cell.reassessment !== null ? `Re-assessed ${formatNumber(cell.reassessment)}%` : null,
                              cell.year.provisional ? "so far" : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        ) : null}
                      </>
                    )}
                  </TableCell>
                );
              })}
              <TableCell className="border-b border-border bg-muted/60 text-right font-semibold tabular-nums">
                {row.year.total === null ? <span className="font-normal text-muted-foreground">—</span> : formatNumber(row.year.total)}
              </TableCell>
              <TableCell className="border-b border-border bg-muted/60 text-right font-semibold tabular-nums">
                {row.year.percentage === null ? (
                  <span className="font-normal text-muted-foreground">—</span>
                ) : (
                  `${formatNumber(row.year.percentage)}%`
                )}
              </TableCell>
              <TableCell className="border-b border-border bg-muted/60 text-right tabular-nums">
                {formatNumber(row.notYetCompetent)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
