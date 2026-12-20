import { TableSkeleton } from "@/components/shared/table-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Safe without an (index) group: the page has no subroutes. School membership
 * is decided in the school layout before this streams; the admin-only check
 * is the page's, so a staff member sees this briefly before the 404.
 */
export default function SettingsLoading() {
  return (
    <main id="main" tabIndex={-1} className="space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <Skeleton className="h-4 w-52" />

      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      <Skeleton className="h-64 w-full rounded-xl" />

      <TableSkeleton columns={4} />

      <TableSkeleton columns={5} />
    </main>
  );
}
