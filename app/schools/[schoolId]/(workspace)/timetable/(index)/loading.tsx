import { Skeleton } from "@/components/ui/skeleton";

/** As the page draws it: a card per section, each with its days. */
export default function TimetableLoading() {
  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Skeleton className="h-4 w-52" />

      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>

      <Skeleton className="h-6 w-36" />

      {Array.from({ length: 2 }, (_, index) => (
        <div key={index} className="space-y-4 rounded-xl bg-card p-4 ring-1 ring-border sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-2">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-4 w-48" />
            </div>
            <Skeleton className="h-8 w-20" />
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Skeleton className="h-72" />
            <Skeleton className="h-56" />
          </div>
        </div>
      ))}
    </main>
  );
}
