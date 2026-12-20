import { notFound } from "next/navigation";

import { getSystemMonitor } from "@/lib/authz";
import { countWaitingSupportChats } from "@/lib/queries/support";

/** The badge on the monitors' Support link: chats waiting for an answer. */
export async function GET() {
  // Route Handlers do not run the /system layout, so the check is here.
  if (!(await getSystemMonitor())) notFound();

  return Response.json(
    { count: await countWaitingSupportChats() },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
