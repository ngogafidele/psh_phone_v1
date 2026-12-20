import { notFound } from "next/navigation";

import { getSchoolAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import type { SupportThread } from "@/lib/support";
import { readThread } from "@/lib/support-store";

/**
 * The signed-in user's own support chat, asked for every 30 seconds while it
 * is open. A Route Handler rather than a Server Action because actions run one
 * at a time and would hold up whatever the user presses next.
 */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/schools/[schoolId]/support/messages">,
) {
  const { schoolId } = await params;
  const access = await getSchoolAccess(schoolId);

  // A monitor has no chat of their own; theirs is /system/support.
  if (!access || access.isMonitor) notFound();

  const thread = await readThread(
    prisma,
    { schoolId: access.school.id, userId: access.user.id },
    false,
  );
  const empty: SupportThread = { messages: [], otherReadUpTo: null, unread: 0 };

  return Response.json(thread ?? empty, { headers: { "Cache-Control": "private, no-store" } });
}
