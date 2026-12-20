import { SystemHeader } from "@/components/layout/system-header";
import { requireSystemMonitor } from "@/lib/authz";

/**
 * The System Monitor's view of the whole estate.
 *
 * Closed to everyone else: `requireSystemMonitor` returns a 404 rather than a
 * 403, so the page's existence is not confirmed to someone who may not see it.
 * School users get `/schools`, which lists only their own memberships.
 *
 * The check sits in the layout rather than the page because `loading.tsx` would
 * otherwise let Next stream a 200 shell before the page could respond — the
 * Stage 4 regression.
 */
export default async function SystemLayout({
  children,
}: LayoutProps<"/system">) {
  const user = await requireSystemMonitor();

  return (
    // `data-theme` turns the whole document dark while this layout is mounted
    // (see app/globals.css); leaving for a school page turns it back.
    <div data-theme="monitor-dark" className="flex min-h-full flex-1 flex-col">
      <SystemHeader user={user} />
      {children}
    </div>
  );
}
