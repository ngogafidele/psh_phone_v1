import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Standard page masthead (MASTER §6.6): title, supporting description, an
 * optional context line (school year, current term) and an actions slot.
 *
 * On phones the actions sit under the title and each button grows to fill its
 * row, so they are easy to tap and never squeeze the title. Put the page's main
 * action first: on a phone it is then the first, widest button.
 */
export function PageHeader({
  title,
  description,
  context,
  actions,
  className,
}: {
  title: string;
  description?: string;
  /** Chips or a short line that scopes the page, e.g. "2026-2027 · Term 1". */
  context?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <h1 className="text-xl font-semibold tracking-tight break-words md:text-2xl">
          {title}
        </h1>
        {description ? (
          <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
        ) : null}
        {context ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">{context}</div>
        ) : null}
      </div>

      {actions ? (
        <div
          data-print="hide"
          className="flex flex-wrap items-center gap-2 sm:shrink-0 max-sm:[&>[data-slot=button]]:grow"
        >
          {actions}
        </div>
      ) : null}
    </div>
  );
}

/** A small chip for PageHeader's `context` slot (school year, term, class). */
export function ContextChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center rounded-full border border-border bg-card px-2.5 text-xs font-medium text-foreground">
      {children}
    </span>
  );
}
