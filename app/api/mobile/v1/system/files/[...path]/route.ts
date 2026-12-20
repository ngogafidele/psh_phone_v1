import { getSystemMonitor } from "@/lib/authz";
import { SYSTEM_FILES } from "@/lib/mobile/files";
import { runFile } from "@/lib/mobile/generic";
import { notFound, withMobileAuth } from "@/lib/mobile/route";

/** GET /system/files/{...path}: the website's download at /system/{...path}. */
export const GET = withMobileAuth<{ path: string[] }>(async (request, { params }) => {
  if (!(await getSystemMonitor())) {
    return notFound();
  }

  return runFile(SYSTEM_FILES, request, params.path, { prefix: "/system", params: {} });
});
