import { CardGridSkeleton } from "@/components/shared/table-skeleton";
import { StatCardSkeleton, StatGrid } from "@/components/shared/stat-card";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Scoped to the students overview by the (index) route group.
 *
 * A `loading.tsx` wraps every descendant segment, and once its fallback is
 * streamed the response has already committed HTTP 200 — so a `notFound()`
 * deeper down can no longer set a 404 status. Keeping this boundary inside
 * (index) leaves the class and student detail routes free to return a real 404
 * when someone tries another school's ID.
 */
export default function StudentsLoading() {
  return (
    <main id="main" tabIndex={-1} className="space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <Skeleton className="h-4 w-56" />

      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      <StatGrid>
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </StatGrid>

      <Skeleton className="h-6 w-40" />
      <CardGridSkeleton count={6} />
    </main>
  );
}
