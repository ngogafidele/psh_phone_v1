import { getCurrentUser, getSystemMonitor } from "@/lib/authz";
import { currentPeriod, periodSlug } from "@/lib/finance";

/**
 * Budgets open on the period we are in. A Route Handler rather than a page,
 * so the redirect is a real HTTP one: a page here would stream behind
 * /system/finances/loading.tsx and redirect only in the browser. Route
 * Handlers are not covered by the /system layout's guard, so it checks for
 * itself: signed out goes to sign in, anyone but a System Monitor gets 404.
 */

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getCurrentUser())) {
    return new Response(null, { status: 307, headers: { Location: "/login" } });
  }
  if (!(await getSystemMonitor())) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(null, {
    status: 307,
    headers: { Location: `/system/finances/budgets/${periodSlug(currentPeriod())}`, "Cache-Control": "no-store" },
  });
}
