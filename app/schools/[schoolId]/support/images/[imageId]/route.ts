import { notFound } from "next/navigation";

import { getSchoolAccess } from "@/lib/authz";
import { supportImageResponse } from "@/lib/support-image-response";

/** An image in the signed-in user's own support chat. */
export async function GET(
  request: Request,
  { params }: RouteContext<"/schools/[schoolId]/support/images/[imageId]">,
) {
  const { schoolId, imageId } = await params;
  const access = await getSchoolAccess(schoolId);

  // A monitor has no chat of their own; theirs is /system/support/images.
  if (!access || access.isMonitor) notFound();

  return supportImageResponse(request, imageId, {
    schoolId: access.school.id,
    userId: access.user.id,
  });
}
