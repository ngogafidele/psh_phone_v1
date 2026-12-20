import { StatCardSkeleton, StatGrid } from "@/components/shared/stat-card";
import { TableSkeleton } from "@/components/shared/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Safe without an (index) group: the page has no subroutes, and access is
 * decided in the school layout before this can stream.
 */
export default function PermissionsLoading() {
  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Skeleton className="h-4 w-52" />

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

      {/* As the page draws it: the table from md, cards below (PM-10). */}
      <div className="hidden md:block">
        <TableSkeleton columns={10} />
      </div>
      <ul className="space-y-2 md:hidden" aria-hidden>
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index} className="space-y-2 rounded-xl border border-border bg-card p-3">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-6 w-16" />
            </div>
            <Skeleton className="h-4 w-56 max-w-full" />
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-11 w-36 pointer-coarse:h-11" />
          </li>
        ))}
      </ul>
    </main>
  );
}
