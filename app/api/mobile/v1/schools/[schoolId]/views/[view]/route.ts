import { getSchoolAccess } from "@/lib/authz";
import { runView } from "@/lib/mobile/generic";
import { Args } from "@/lib/mobile/registry";
import { notFound, withMobileAuth } from "@/lib/mobile/route";
import { SCHOOL_VIEWS } from "@/lib/mobile/views";

/**
 * A phone screen's data: GET /schools/{id}/views/{view}?args. Each view runs
 * the same checks and queries as the website page it stands for
 * (lib/mobile/views). A school the caller may not reach is a 404.
 */
export const GET = withMobileAuth<{ schoolId: string; view: string }>(async (request, { params }) => {
  if (!Object.hasOwn(SCHOOL_VIEWS, params.view) || !(await getSchoolAccess(params.schoolId))) {
    return notFound();
  }

  return runView(SCHOOL_VIEWS[params.view], {
    schoolId: params.schoolId,
    args: Args.fromSearch(new URL(request.url).searchParams),
  });
});
