import { StatCardSkeleton, StatGrid } from "@/components/shared/stat-card";
import { TableSkeleton } from "@/components/shared/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Scoped to the history page by the (index) route group, so a message from
 * another school can still answer a real 404 — see staff/(index)/loading.tsx.
 * The wallet block is drawn too, so the page does not jump (MS-04).
 */
export default function MessagingLoading() {
  return (
    <main id="main" tabIndex={-1} className="space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <Skeleton className="h-4 w-48" />

      <div className="space-y-2">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      {/* The wallet card. */}
      <div className="flex items-center gap-3 rounded-xl bg-card px-5 py-6 ring-1 ring-border">
        <Skeleton className="size-11 rounded-xl" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-3 w-56 max-w-full" />
        </div>
      </div>

      <StatGrid>
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </StatGrid>

      <Skeleton className="h-6 w-24" />
      <div className="hidden md:block">
        <TableSkeleton columns={5} rows={6} />
      </div>
      <ul className="space-y-2 md:hidden" aria-hidden>
        {Array.from({ length: 4 }, (_, index) => (
          <li key={index} className="space-y-2 rounded-xl border border-border bg-card p-3">
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-6 w-32" />
          </li>
        ))}
      </ul>
    </main>
  );
}
