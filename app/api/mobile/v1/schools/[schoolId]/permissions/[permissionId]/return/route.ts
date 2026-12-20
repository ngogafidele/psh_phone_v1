import { markReturnedAction } from "@/app/schools/[schoolId]/(workspace)/permissions/actions";
import { getFeatureAccess } from "@/lib/authz";
import { ACTION_DENIAL, failure, json, notFound, withMobileAuth } from "@/lib/mobile/route";

/**
 * Confirms a student is back, through the website's `markReturnedAction`: the
 * time is the server's clock and the confirmer is the signed-in user.
 */
export const POST = withMobileAuth<{ schoolId: string; permissionId: string }>(async (_request, { params }) => {
  if (!(await getFeatureAccess(params.schoolId, "permissions"))) {
    return notFound();
  }

  const form = new FormData();
  form.set("permissionId", params.permissionId);

  const result = await markReturnedAction(params.schoolId, form);

  if (!result.ok) {
    if (result.error === ACTION_DENIAL || result.error === "That permission was not found.") {
      return notFound();
    }

    return failure(409, result.error);
  }

  return json({ ok: true });
});
