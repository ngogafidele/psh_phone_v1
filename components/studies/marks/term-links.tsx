import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * The terms of the class's academic year as links (`?term=`), the shown one
 * filled, as the Permissions status filter is. Marks are always for one term,
 * so the term in view is never left implicit. A TVET level's results add the
 * whole year after the terms (`yearHref`), active when `activeId` is "year".
 */
export function TermLinks({
  basePath,
  terms,
  activeId,
  yearHref,
  query = "",
}: {
  basePath: string;
  terms: { id: string; name: string; isCurrent: boolean }[];
  activeId: string;
  yearHref?: string;
  /** More of the query to keep on each term's link, e.g. "&detail=1". */
  query?: string;
}) {
  if (terms.length < 2 && !yearHref) {
    return null;
  }

  const linkClass = (active: boolean) =>
    cn(
      "inline-flex items-center rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors outline-none pointer-coarse:min-h-11 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      active ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-secondary",
    );

  return (
    <nav aria-label="Term" className="flex flex-wrap gap-2">
      {terms.map((term) => {
        const active = term.id === activeId;

        return (
          <Link
            key={term.id}
            href={`${basePath}?term=${encodeURIComponent(term.id)}${query}`}
            aria-current={active ? "page" : undefined}
            className={linkClass(active)}
          >
            {term.name}
            {term.isCurrent ? (
              // Full white on the active term: at 80% it was 3.9:1 (audit SD-13).
              <span className={cn("ml-1 text-xs font-normal", active ? "text-primary-foreground" : "text-muted-foreground")}>
                (current)
              </span>
            ) : null}
          </Link>
        );
      })}
      {yearHref ? (
        <Link href={yearHref} aria-current={activeId === "year" ? "page" : undefined} className={linkClass(activeId === "year")}>
          The year
        </Link>
      ) : null}
    </nav>
  );
}
