import { StatCardSkeleton, StatGrid } from "@/components/shared/stat-card";
import { TableSkeleton } from "@/components/shared/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function BudgetLoading() {
  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[96rem] flex-1 space-y-6 px-4 py-8 md:px-6">
      <div className="space-y-2">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      <StatGrid className="xl:grid-cols-3">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </StatGrid>

      <TableSkeleton columns={5} rows={6} />
    </main>
  );
}
