import Link from "next/link";

import { TurnedLabel } from "@/components/studies/marks/turned-label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatNumber } from "@/lib/format";
import {
  cellKey,
  type MarksheetCell,
  type MarksheetGroup,
  type MarksheetRow,
} from "@/lib/marksheet";
import { cn } from "@/lib/utils";

/**
 * A class's marksheet (2026-12-15): a two-row header, each subject's name
 * over its columns (a term's CAT, exam and total, or the year's term totals
 * and annual figure), then each student's row with their total, % and
 * position. The layout is the Results table's: the header stays in view while
 * the rows scroll, the name while the subjects do, and on a phone the % and
 * position sit under the name.
 *
 * The table is as wide as its figures, not the screen: with marks only a
 * subject is one narrow column, and stretched to fill the page they left
 * wide gaps (the user, 2026-12-15). When every subject has one column the
 * header is one row, the subject over its maximum, as a second row would
 * only repeat "Total".
 *
 * A TVET module's heading is its name, written vertically and reading upwards
 * (2026-12-17), so a long name costs height, not width; past about 11rem it
 * wraps onto a second line beside the first.
 */

function CellValue({ cell }: { cell: MarksheetCell }) {
  if (cell === null) return <span className="text-muted-foreground">—</span>;
  if (typeof cell === "number") return <>{formatNumber(cell)}</>;
  if (typeof cell === "string") return <>{cell}</>;

  return (
    <span
      className={cn(
        "text-xs font-medium whitespace-nowrap",
        cell.tone === "danger" ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {cell.text}
    </span>
  );
}

export function MarksheetTable({
  label,
  groups,
  totalOutOf,
  rows,
  groupHref,
}: {
  label: string;
  groups: MarksheetGroup[];
  totalOutOf: number;
  rows: MarksheetRow[];
  /** Where a subject's heading leads (its mark sheet). */
  groupHref?: (groupId: string) => string;
}) {
  const compact = groups.every((group) => group.columns.length === 1);
  const headerRows = compact ? 1 : 2;
  const subjectLabel = (group: MarksheetGroup) => {
    const label = groupHref ? (
      <Link
        href={groupHref(group.id)}
        className="rounded outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        title={group.title}
      >
        {group.label}
      </Link>
    ) : (
      <span title={group.title}>{group.label}</span>
    );
    return group.turned ? <TurnedLabel>{label}</TurnedLabel> : label;
  };

  return (
    <div className="w-fit max-w-full overflow-hidden rounded-xl bg-card ring-1 ring-border">
      <Table
        aria-label={label}
        containerClassName="max-h-[calc(100dvh-10rem)] overflow-auto overscroll-contain print:max-h-none"
        className="w-auto border-separate border-spacing-0"
      >
        <TableHeader className="sticky top-0 z-20 bg-card">
          <TableRow className="hover:bg-transparent">
            <TableHead
              rowSpan={headerRows}
              className="hidden w-12 border-b border-border bg-card text-right align-bottom md:table-cell"
            >
              Pos.
            </TableHead>
            <TableHead
              rowSpan={headerRows}
              className="sticky left-0 z-30 w-[44vw] min-w-28 max-w-60 border-b border-r border-border bg-card align-bottom shadow-[1px_0_0_var(--border)] md:w-auto md:min-w-48"
            >
              Student
            </TableHead>
            {groups.map((group) =>
              compact ? (
                <TableHead
                  key={group.id}
                  scope="col"
                  className={cn(
                    "h-auto border-b border-l border-border bg-card py-1.5 align-bottom",
                    group.turned ? "text-center" : "text-right",
                  )}
                >
                  {subjectLabel(group)}
                  {group.columns[0].outOf !== null ? (
                    <span className="block text-xs font-normal text-muted-foreground">
                      / {formatNumber(group.columns[0].outOf)}
                    </span>
                  ) : null}
                </TableHead>
              ) : (
                <TableHead
                  key={group.id}
                  colSpan={group.columns.length}
                  scope="colgroup"
                  className={cn("border-b border-l border-border bg-card text-center", group.turned && "h-auto py-1.5 align-bottom")}
                >
                  {subjectLabel(group)}
                </TableHead>
              ),
            )}
            <TableHead
              rowSpan={headerRows}
              className="border-b border-l border-border bg-muted text-right align-bottom"
            >
              Total
              <span className="block text-xs font-normal text-muted-foreground">
                / {formatNumber(totalOutOf)}
              </span>
            </TableHead>
            <TableHead
              rowSpan={headerRows}
              className="border-b border-border bg-muted text-right align-bottom"
            >
              %
            </TableHead>
          </TableRow>
          {compact ? null : (
            <TableRow className="hover:bg-transparent">
              {groups.flatMap((group) =>
                group.columns.map((column, index) => (
                  <TableHead
                    key={cellKey(group, column)}
                    scope="col"
                    title={column.title}
                    className={cn(
                      "h-auto border-b border-border bg-card py-1.5 text-right text-xs",
                      index === 0 && "border-l",
                      column.emphasis
                        ? "text-foreground"
                        : "font-normal text-muted-foreground",
                    )}
                  >
                    {column.label}
                    {column.outOf !== null ? (
                      <span className="block font-normal text-muted-foreground">
                        / {formatNumber(column.outOf)}
                      </span>
                    ) : null}
                  </TableHead>
                )),
              )}
            </TableRow>
          )}
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id} className="hover:bg-transparent">
              <TableCell className="hidden border-b border-border text-right font-semibold tabular-nums md:table-cell">
                {row.position ?? (
                  <span className="font-normal text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="sticky left-0 z-10 w-[44vw] min-w-28 max-w-60 border-b border-r border-border bg-card whitespace-normal shadow-[1px_0_0_var(--border)] md:w-auto md:min-w-48">
                <span className="block leading-snug font-medium break-words">
                  {row.name}
                </span>
                {/* Phones: the figures that matter, under the name. */}
                <span className="block text-sm font-semibold tabular-nums md:hidden">
                  {row.percentage === null ? (
                    <span className="font-normal text-muted-foreground">
                      Not complete
                    </span>
                  ) : (
                    <>
                      {formatNumber(row.percentage)}%
                      {row.position ? (
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          · Pos. {formatNumber(row.position)}
                        </span>
                      ) : null}
                    </>
                  )}
                </span>
                <span className="hidden font-mono text-xs text-muted-foreground md:block">
                  {row.studentNumber}
                </span>
              </TableCell>
              {groups.flatMap((group) =>
                group.columns.map((column, index) => (
                  <TableCell
                    key={cellKey(group, column)}
                    className={cn(
                      "border-b border-border text-right tabular-nums",
                      index === 0 && "border-l",
                      column.emphasis && "font-semibold",
                    )}
                  >
                    <CellValue
                      cell={row.cells[cellKey(group, column)] ?? null}
                    />
                  </TableCell>
                )),
              )}
              <TableCell className="border-b border-l border-border bg-muted/60 text-right font-semibold tabular-nums">
                {row.total === null ? (
                  <span className="font-normal text-muted-foreground">—</span>
                ) : (
                  formatNumber(row.total)
                )}
              </TableCell>
              <TableCell className="border-b border-border bg-muted/60 text-right font-semibold tabular-nums">
                {row.percentage === null ? (
                  <span className="font-normal text-muted-foreground">—</span>
                ) : (
                  `${formatNumber(row.percentage)}%`
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
