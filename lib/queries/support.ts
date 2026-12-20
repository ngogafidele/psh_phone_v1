import "server-only";

import { prisma } from "@/lib/db";
import type { SchoolRole } from "@/lib/generated/prisma/enums";
import { byInboxOrder, chatStanding, messagePreview } from "@/lib/support";
import { liveMessagesWhere } from "@/lib/support-store";

/**
 * The monitors' inbox. These read across every school, so they serve only a
 * caller that has passed `requireSystemMonitor()` or `getSystemMonitor()`.
 */

/** Every chat with a message from the last 7 days, those waiting first. */
export async function listSupportChats() {
  const now = new Date();
  const live = liveMessagesWhere(now);

  const chats = await prisma.supportChat.findMany({
    where: { messages: { some: live } },
    select: {
      id: true,
      doneUpTo: true,
      monitorsReadUpTo: true,
      school: { select: { id: true, name: true } },
      user: {
        select: {
          name: true,
          memberships: { select: { schoolId: true, role: true, isActive: true } },
        },
      },
      messages: {
        where: live,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, fromMonitor: true, createdAt: true, body: true, imageCount: true },
      },
    },
  });

  return chats
    .flatMap((chat) => {
      const latest = chat.messages[0];
      if (!latest) return [];

      const membership = chat.user.memberships.find((row) => row.schoolId === chat.school.id);

      return {
        id: chat.id,
        school: chat.school,
        userName: chat.user.name,
        /** Null once they no longer belong to the school. */
        role: (membership?.isActive ? membership.role : null) as SchoolRole | null,
        latest: {
          fromMonitor: latest.fromMonitor,
          preview: messagePreview(latest.body, latest.imageCount).slice(0, 140),
        },
        latestAt: latest.createdAt,
        ...chatStanding(chat.messages, chat),
      };
    })
    .sort(byInboxOrder);
}

export type SupportInboxChat = Awaited<ReturnType<typeof listSupportChats>>[number];

/** How many chats wait for an answer: the badge on the monitors' Support link. */
export async function countWaitingSupportChats(): Promise<number> {
  const live = liveMessagesWhere();

  const chats = await prisma.supportChat.findMany({
    where: { messages: { some: live } },
    select: {
      doneUpTo: true,
      monitorsReadUpTo: true,
      messages: { where: live, select: { fromMonitor: true, createdAt: true } },
    },
  });

  return chats.filter((chat) => chatStanding(chat.messages, chat).waitingSince !== null).length;
}
