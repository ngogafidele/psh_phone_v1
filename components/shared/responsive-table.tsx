import Link from "next/link";
import { Fragment, type ReactNode } from "react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

/**
 * Where a column's value goes in the phone card (MASTER §6.3):
 *
 *   title    the bold first line; with `rowHref` it is the row's link in both
 *            views (pass plain text: the table wraps it in the link)
 *   badge    right of the title (statuses)
 *   meta     the muted second line, joined with " · "
 *   detail   a "Label  value" line below
 *   actions  a row of buttons at the bottom of the card
 *   hidden   desktop only (repeats something the card already shows)
 */
export type CardRole = "title" | "badge" | "meta" | "detail" | "actions" | "hidden";

export type ResponsiveColumn<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  card: CardRole;
  /** Label for a `detail` line; defaults to the header when it is text. */
  cardLabel?: string;
  /** Right-aligned, tabular figures (numbers, money, marks). */
  numeric?: boolean;
  /** Extra classes for this column's desktop cells, e.g. a min width. */
  className?: string;
  headClassName?: string;
  /** For a sortable column: the current sort, announced on its header. */
  ariaSort?: "ascending" | "descending" | "none";
};

// Written out in full: Tailwind keeps only classes it sees as whole strings.
const SHOW_TABLE = { md: "md:block", xl: "xl:block" } as const;
const HIDE_CARDS = { md: "md:hidden", xl: "xl:hidden" } as const;

/**
 * One definition, two layouts: a table from `md` up (or `tableFrom`), a list of
 * cards below it. Both come from the same columns, so a phone never loses a
 * fact the desktop shows, and the two can't drift apart. Printing always uses
 * the table.
 *
 * Plain markup with no hooks, so it renders on the server or inside a client
 * component alike.
 */
export function ResponsiveTable<T>({
  label,
  rows,
  columns,
  rowKey,
  rowHref,
  rowClassName,
  className,
  tableFrom = "md",
}: {
  /** Names the table for screen readers ("Students in S2 A"). */
  label: string;
  rows: readonly T[];
  columns: readonly ResponsiveColumn<T>[];
  rowKey: (row: T) => string;
  /** When set, each card's title links here (and the card is the tap target). */
  rowHref?: (row: T) => string | undefined;
  rowClassName?: (row: T) => string | undefined;
  className?: string;
  /**
   * The width the table starts at. A wide table (many columns) can keep its
   * cards longer, beside the sidebar on tablets and small laptops.
   */
  tableFrom?: keyof typeof SHOW_TABLE;
}) {
  const by = (role: CardRole) => columns.filter((column) => column.card === role);
  const titles = by("title");
  const badges = by("badge");
  const metas = by("meta");
  const details = by("detail");
  const actions = by("actions");

  return (
    <div className={className}>
      <Table aria-label={label} containerClassName={cn("hidden print:block", SHOW_TABLE[tableFrom])}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {columns.map((column) => (
              <TableHead
                key={column.key}
                aria-sort={column.ariaSort}
                className={cn(column.numeric && "text-right", column.headClassName)}
              >
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const href = rowHref?.(row);

            return (
              <TableRow key={rowKey(row)} className={rowClassName?.(row)}>
                {columns.map((column) => (
                  <TableCell
                    key={column.key}
                    className={cn(
                      column.numeric && "text-right tabular-nums",
                      column.card === "title" && "font-medium",
                      column.className,
                    )}
                  >
                    {href && column.card === "title" ? (
                      <Link
                        href={href}
                        className="rounded-sm outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {column.cell(row)}
                      </Link>
                    ) : (
                      column.cell(row)
                    )}
                  </TableCell>
                ))}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <ul aria-label={label} className={cn("space-y-2 print:hidden", HIDE_CARDS[tableFrom])}>
        {rows.map((row) => {
          const href = rowHref?.(row);
          const metaValues = metas
            .map((column) => ({ key: column.key, value: column.cell(row) }))
            .filter(({ value }) => value !== null && value !== undefined && value !== "" && value !== false);

          return (
            <li
              key={rowKey(row)}
              className={cn(
                "relative space-y-2 rounded-xl border border-border bg-card p-3 text-sm",
                href && "transition-colors has-[a[data-card-link]:hover]:border-primary/40",
                rowClassName?.(row),
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 text-base font-semibold break-words">
                  {href ? (
                    // The whole card is the tap target; buttons below sit above
                    // the stretched link (relative z-10).
                    <Link
                      href={href}
                      data-card-link
                      className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
                    >
                      {titles.map((column) => (
                        <Fragment key={column.key}>{column.cell(row)}</Fragment>
                      ))}
                    </Link>
                  ) : (
                    titles.map((column) => <Fragment key={column.key}>{column.cell(row)}</Fragment>)
                  )}
                </div>
                {badges.length > 0 ? (
                  <div className="relative z-10 flex shrink-0 flex-wrap justify-end gap-1">
                    {badges.map((column) => (
                      <Fragment key={column.key}>{column.cell(row)}</Fragment>
                    ))}
                  </div>
                ) : null}
              </div>

              {metaValues.length > 0 ? (
                <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-muted-foreground">
                  {metaValues.map(({ key, value }, index) => (
                    <Fragment key={key}>
                      {index > 0 ? <span aria-hidden>·</span> : null}
                      <span className="min-w-0 break-words">{value}</span>
                    </Fragment>
                  ))}
                </p>
              ) : null}

              {details.length > 0 ? (
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
                  {details.map((column) => (
                    <Fragment key={column.key}>
                      <dt className="text-muted-foreground">
                        {column.cardLabel ??
                          (typeof column.header === "string" ? column.header : column.key)}
                      </dt>
                      <dd className={cn("relative z-10 min-w-0 break-words", column.numeric && "tabular-nums")}>
                        {column.cell(row)}
                      </dd>
                    </Fragment>
                  ))}
                </dl>
              ) : null}

              {actions.length > 0 ? (
                <div className="relative z-10 flex flex-wrap items-center gap-2 pt-1">
                  {actions.map((column) => (
                    <Fragment key={column.key}>{column.cell(row)}</Fragment>
                  ))}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
