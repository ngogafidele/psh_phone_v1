import { getSystemMonitor } from "@/lib/authz";
import { runView } from "@/lib/mobile/generic";
import { Args } from "@/lib/mobile/registry";
import { notFound, withMobileAuth } from "@/lib/mobile/route";
import { SYSTEM_VIEWS } from "@/lib/mobile/views/system";

/** GET /system/views/{view}: System Monitors only; anyone else gets a 404. */
export const GET = withMobileAuth<{ view: string }>(async (request, { params }) => {
  if (!Object.hasOwn(SYSTEM_VIEWS, params.view) || !(await getSystemMonitor())) {
    return notFound();
  }

  return runView(SYSTEM_VIEWS[params.view], { args: Args.fromSearch(new URL(request.url).searchParams) });
});
