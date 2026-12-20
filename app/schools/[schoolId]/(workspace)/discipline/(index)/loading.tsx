import { CardGridSkeleton } from "@/components/shared/table-skeleton";
import { StatCardSkeleton, StatGrid } from "@/components/shared/stat-card";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Scoped to the dashboard by the (index) route group, so the class and student
 * routes below keep returning a real 404 for another school's ID rather than a
 * 200 whose body happens to render the not-found page.
 */
export default function DisciplineLoading() {
  return (
    <main id="main" tabIndex={-1} className="space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <Skeleton className="h-4 w-52" />

      <div className="space-y-2">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      <StatGrid>
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </StatGrid>

      <Skeleton className="h-6 w-24" />
      <CardGridSkeleton count={6} />
    </main>
  );
}
