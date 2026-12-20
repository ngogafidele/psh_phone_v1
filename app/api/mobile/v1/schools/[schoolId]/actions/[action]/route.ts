import { getSchoolAccess } from "@/lib/authz";
import { SCHOOL_ACTIONS } from "@/lib/mobile/actions";
import { runAction } from "@/lib/mobile/generic";
import { notFound, withMobileAuth } from "@/lib/mobile/route";

/**
 * POST /schools/{id}/actions/{action}: runs the website's own Server Action
 * (lib/mobile/actions), so its checks, rules and messages are the website's.
 */
export const POST = withMobileAuth<{ schoolId: string; action: string }>(async (request, { params }) => {
  if (!Object.hasOwn(SCHOOL_ACTIONS, params.action) || !(await getSchoolAccess(params.schoolId))) {
    return notFound();
  }

  const action = SCHOOL_ACTIONS[params.action]!;

  return runAction((input) => action(params.schoolId, input), request);
});
