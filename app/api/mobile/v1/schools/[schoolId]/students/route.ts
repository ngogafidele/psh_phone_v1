import { searchStudentsAction } from "@/lib/actions/student-search";
import { json, notFound, withMobileAuth } from "@/lib/mobile/route";

/**
 * Student search: name or student number, two characters or more. The
 * website's own search action, so the phone finds exactly what the school
 * header's search box would.
 */
export const GET = withMobileAuth<{ schoolId: string }>(async (request, { params }) => {
  const query = new URL(request.url).searchParams.get("q") ?? "";
  const outcome = await searchStudentsAction(params.schoolId, query);

  if (!outcome.ok) {
    return notFound();
  }

  return json({ ok: true, students: outcome.students });
});
