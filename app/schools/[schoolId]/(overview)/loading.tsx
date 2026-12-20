import { StatCardSkeleton, StatGrid } from "@/components/shared/stat-card";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Drawn as the dashboard is (DB-11): identity strip, four figures, then the
 * feature cards, compact rows on a phone.
 */
export default function SchoolDashboardLoading() {
  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-6 sm:px-6 sm:py-8 md:space-y-8 lg:px-8">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-lg" />
        <div className="space-y-2">
          <Skeleton className="h-7 w-56 max-w-full" />
          <Skeleton className="h-5 w-40" />
        </div>
      </div>

      <StatGrid>
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </StatGrid>

      <div className="space-y-3">
        <Skeleton className="h-5 w-32" />
        <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <li key={index} className="flex min-h-18 items-center gap-3 rounded-xl bg-card p-3 ring-1 ring-border sm:block sm:space-y-4 sm:p-5">
              <Skeleton className="size-10 shrink-0 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-5 w-28" />
                <Skeleton className="h-3 w-full" />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
