import { notFound } from "next/navigation";

import { getSchoolAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { countUnreadReplies } from "@/lib/support-store";

/** The badge on the Support button: replies the signed-in user has not seen. */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/schools/[schoolId]/support/unread">,
) {
  const { schoolId } = await params;
  const access = await getSchoolAccess(schoolId);

  if (!access || access.isMonitor) notFound();

  const count = await countUnreadReplies(prisma, {
    schoolId: access.school.id,
    userId: access.user.id,
  });

  return Response.json({ count }, { headers: { "Cache-Control": "private, no-store" } });
}
