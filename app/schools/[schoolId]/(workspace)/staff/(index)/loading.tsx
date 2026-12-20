import { StatCardSkeleton, StatGrid } from "@/components/shared/stat-card";
import { TableSkeleton } from "@/components/shared/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Scoped to the directory by the (index) route group.
 *
 * A loading boundary wraps every descendant segment, and once its fallback is
 * streamed the response has already committed HTTP 200 — so a `notFound()`
 * deeper down could no longer set a 404. Keeping it inside (index) leaves the
 * staff profile route free to return a real 404 for another school's ID.
 */
export default function StaffLoading() {
  return (
    <main id="main" tabIndex={-1} className="space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <Skeleton className="h-4 w-48" />

      <div className="space-y-2">
        <Skeleton className="h-8 w-28" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      <StatGrid>
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </StatGrid>

      <Skeleton className="h-6 w-28" />
      <Skeleton className="h-9 w-full" />
      <TableSkeleton columns={6} rows={8} />
    </main>
  );
}
