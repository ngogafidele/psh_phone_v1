import { recordViolationAction } from "@/app/schools/[schoolId]/(workspace)/discipline/actions";
import { getFeatureAccess } from "@/lib/authz";
import {
  ACTION_DENIAL,
  failure,
  formDataFrom,
  json,
  notFound,
  readJson,
  withMobileAuth,
} from "@/lib/mobile/route";

/**
 * Records a violation for one student, through the website's own
 * `recordViolationAction`: the same checks (an active violation of this
 * school, points no more than its usual deduction, a date inside a term, not
 * in the future, no new violations for an expelled student), the same audit
 * stamp and the same opt-in text to Parent 1.
 *
 * Body: { studentId, violationId, occurredAt: "YYYY-MM-DD", pointsDeducted,
 * notes?, notifyParent }.
 */
export const POST = withMobileAuth<{ schoolId: string }>(async (request, { params }) => {
  if (!(await getFeatureAccess(params.schoolId, "discipline"))) {
    return notFound();
  }

  const body = await readJson(request);

  if (!body) {
    return failure(400, "Check the details of the violation.");
  }

  const form = formDataFrom(body, ["studentId", "violationId", "occurredAt", "pointsDeducted", "notes"]);

  if (body.notifyParent === true) {
    form.set("notifyGuardian", "true");
  }

  const result = await recordViolationAction(params.schoolId, form);

  if (!result.ok) {
    return result.error === ACTION_DENIAL
      ? notFound()
      : failure(422, result.error, { fieldErrors: result.fieldErrors });
  }

  return json(
    {
      ok: true,
      pointsApplied: result.applied,
      pointsNow: result.current,
      parentNotice: result.notice,
    },
    201,
  );
});
