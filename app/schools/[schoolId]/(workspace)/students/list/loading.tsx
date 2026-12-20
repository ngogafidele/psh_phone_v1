import { TableSkeleton } from "@/components/shared/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Safe to sit directly on this segment: it has no dynamic children, so there is
 * no deeper `notFound()` whose 404 a streamed 200 could pre-empt — the reason
 * the students overview keeps its own boundary inside (index).
 */
export default function StudentsListLoading() {
  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Skeleton className="h-4 w-64" />

      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>

      <Skeleton className="h-9 w-full pointer-coarse:h-11" />

      {/* The table from md; the student cards below it, as the page draws them (SL-14). */}
      <div className="hidden md:block">
        <TableSkeleton />
      </div>
      <ul className="space-y-2 md:hidden" aria-hidden>
        {Array.from({ length: 8 }, (_, index) => (
          <li key={index} className="space-y-2 rounded-xl border border-border bg-card p-3">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-6 w-16" />
            </div>
            <Skeleton className="h-4 w-52 max-w-full" />
            <Skeleton className="h-4 w-36" />
          </li>
        ))}
      </ul>
    </main>
  );
}
