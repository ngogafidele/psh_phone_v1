import { getSystemMonitor } from "@/lib/authz";
import { SYSTEM_ACTIONS } from "@/lib/mobile/actions/system";
import { runAction } from "@/lib/mobile/generic";
import { notFound, withMobileAuth } from "@/lib/mobile/route";

/** POST /system/actions/{action}: a System Monitor's Server Action. */
export const POST = withMobileAuth<{ action: string }>(async (request, { params }) => {
  if (!Object.hasOwn(SYSTEM_ACTIONS, params.action) || !(await getSystemMonitor())) {
    return notFound();
  }

  return runAction(SYSTEM_ACTIONS[params.action], request);
});
