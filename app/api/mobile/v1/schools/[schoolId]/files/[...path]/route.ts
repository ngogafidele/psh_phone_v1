import { getSchoolAccess } from "@/lib/authz";
import { SCHOOL_FILES } from "@/lib/mobile/files";
import { runFile } from "@/lib/mobile/generic";
import { notFound, withMobileAuth } from "@/lib/mobile/route";

/**
 * GET /schools/{id}/files/{...path}: the website's download at
 * /schools/{id}/{...path} (PDF or Excel), built by the website's own route.
 */
export const GET = withMobileAuth<{ schoolId: string; path: string[] }>(async (request, { params }) => {
  if (!(await getSchoolAccess(params.schoolId))) {
    return notFound();
  }

  return runFile(SCHOOL_FILES, request, params.path, {
    prefix: `/schools/${encodeURIComponent(params.schoolId)}`,
    params: { schoolId: params.schoolId },
  });
});
