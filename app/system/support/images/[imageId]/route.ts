import { notFound } from "next/navigation";

import { getSystemMonitor } from "@/lib/authz";
import { supportImageResponse } from "@/lib/support-image-response";

/** An image in any school's support chat, for a System Monitor. */
export async function GET(
  request: Request,
  { params }: RouteContext<"/system/support/images/[imageId]">,
) {
  // Route Handlers do not run the /system layout, so the check is here.
  if (!(await getSystemMonitor())) notFound();

  return supportImageResponse(request, (await params).imageId, null);
}
