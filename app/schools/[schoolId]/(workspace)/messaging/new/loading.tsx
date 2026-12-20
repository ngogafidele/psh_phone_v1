import { Skeleton } from "@/components/ui/skeleton";

/**
 * While every active student loads for the recipient list (MS-18). Safe here:
 * the page has no dynamic segment of its own, and access is decided in the
 * messaging layout before this can stream.
 */
export default function NewMessageLoading() {
  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Skeleton className="h-4 w-56" />

      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-full max-w-2xl" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-3">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-11 w-full" />
          <div className="divide-y divide-border rounded-xl bg-card ring-1 ring-border">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="flex items-center gap-3 px-3 py-3">
                <Skeleton className="size-4 rounded" />
                <Skeleton className="h-4 w-40" />
                <Skeleton className="ml-auto hidden h-4 w-24 md:block" />
              </div>
            ))}
          </div>
        </div>
        <Skeleton className="hidden h-64 rounded-xl lg:block" />
      </div>
    </main>
  );
}
