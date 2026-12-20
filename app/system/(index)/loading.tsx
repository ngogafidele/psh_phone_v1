import { CardGridSkeleton } from "@/components/shared/table-skeleton";
import { StatCardSkeleton, StatGrid } from "@/components/shared/stat-card";
import { Skeleton } from "@/components/ui/skeleton";

export default function SystemLoading() {
  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[96rem] flex-1 space-y-8 px-4 py-6 sm:py-8 md:px-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      {/* The section bar, as the page draws it (SM-16). */}
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-9 w-24 rounded-full" />
        <Skeleton className="h-9 w-20 rounded-full" />
        <Skeleton className="h-9 w-28 rounded-full" />
        <Skeleton className="h-9 w-24 rounded-full" />
      </div>

      <StatGrid className="xl:grid-cols-5">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </StatGrid>

      <CardGridSkeleton count={6} />
    </main>
  );
}
