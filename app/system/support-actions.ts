"use server";

import { getSystemMonitor } from "@/lib/authz";
import { prisma } from "@/lib/db";
import type { SupportSendResult } from "@/lib/support";
import { sendFromForm } from "@/lib/support-send";
import { markSupportDone, markSupportRead } from "@/lib/support-store";

/** The monitors' side of the support chats. System Monitors only, checked in each. */

const REFUSED = "Only a System Monitor can do this.";

export async function replySupportAction(
  chatId: string,
  /** See `sendFromForm`. */
  formData: FormData,
): Promise<SupportSendResult> {
  const monitor = await getSystemMonitor();

  if (!monitor || typeof chatId !== "string" || !(formData instanceof FormData)) {
    return { ok: false, error: REFUSED };
  }

  const chat = await prisma.supportChat.findUnique({
    where: { id: chatId },
    select: { school: { select: { id: true, slug: true } } },
  });

  if (!chat) return { ok: false, error: "This chat could not be found." };

  return sendFromForm(
    { chatId },
    chat.school,
    { senderId: monitor.id, fromMonitor: true, pagePath: null },
    formData,
  );
}

export async function markSupportChatReadAction(chatId: string, messageId: string): Promise<void> {
  const monitor = await getSystemMonitor();

  if (!monitor || typeof chatId !== "string" || typeof messageId !== "string") return;

  await markSupportRead(prisma, { chatId }, messageId, true);
}

export async function markSupportDoneAction(
  chatId: string,
  messageId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const monitor = await getSystemMonitor();

  if (!monitor || typeof chatId !== "string" || typeof messageId !== "string") {
    return { ok: false, error: REFUSED };
  }

  const done = await markSupportDone(prisma, { chatId, messageId, monitorId: monitor.id });

  return done
    ? { ok: true }
    : { ok: false, error: "This chat changed. Refresh the page to see it as it is now." };
}
