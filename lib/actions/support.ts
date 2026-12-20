"use server";

import { getSchoolAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { cleanPagePath, type SupportSendResult } from "@/lib/support";
import { sendFromForm } from "@/lib/support-send";
import { markSupportRead } from "@/lib/support-store";

/**
 * A school user's side of the support chat. The chat is always their own: it
 * is found by the signed-in user and the school the server returned, so no
 * chat id is ever taken from the browser. Here rather than beside a route
 * because the header carries it on every school page. Not a switchable
 * feature: a school must always be able to ask for help.
 *
 * A System Monitor has no chat of their own; they answer at /system/support
 * (`app/system/support-actions.ts`).
 */

export async function sendSupportMessageAction(
  schoolId: string,
  /** See `sendFromForm`, plus `pagePath`. */
  formData: FormData,
): Promise<SupportSendResult> {
  const access = await getSchoolAccess(schoolId);

  if (!access || access.isMonitor || !(formData instanceof FormData)) {
    return { ok: false, error: "You cannot send messages here." };
  }

  return sendFromForm(
    { schoolId: access.school.id, userId: access.user.id },
    access.school,
    {
      senderId: access.user.id,
      fromMonitor: false,
      pagePath: cleanPagePath(access.school.id, formData.get("pagePath")),
    },
    formData,
  );
}

export async function markSupportReadAction(schoolId: string, messageId: string): Promise<void> {
  const access = await getSchoolAccess(schoolId);

  if (!access || access.isMonitor || typeof messageId !== "string") return;

  await markSupportRead(
    prisma,
    { schoolId: access.school.id, userId: access.user.id },
    messageId,
    false,
  );
}
