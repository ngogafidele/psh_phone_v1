"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";

import {
  markSupportChatReadAction,
  markSupportDoneAction,
  replySupportAction,
} from "@/app/system/support-actions";
import { ChatThread } from "@/components/support/chat-thread";
import { SUPPORT_CHANGED_EVENT } from "@/components/support/use-poll";
import { useChatSender } from "@/components/support/use-chat-sender";
import { Button } from "@/components/ui/button";
import type { SupportThread } from "@/lib/support";
import { toast } from "@/lib/toast";

/**
 * The chat a System Monitor has open. The page around it asks the server again
 * every 30 seconds while a chat is open; this marks what arrived as seen, for all monitors.
 */
export function MonitorChat({
  chatId,
  title,
  subtitle,
  thread,
  waiting,
}: {
  chatId: string;
  title: string;
  subtitle: string;
  thread: SupportThread;
  waiting: boolean;
}) {
  const router = useRouter();
  const [marking, startMarking] = useTransition();

  function changed() {
    router.refresh();
    window.dispatchEvent(new Event(SUPPORT_CHANGED_EVENT));
  }

  const sender = useChatSender((formData) => replySupportAction(chatId, formData), changed);

  const latestFromUser = thread.messages.findLast((message) => !message.fromMonitor)?.id;
  const unread = thread.unread > 0;

  useEffect(() => {
    if (!unread || !latestFromUser) return;

    markSupportChatReadAction(chatId, latestFromUser).then(
      () => router.refresh(),
      // Not worth a message: the next new message marks it again.
      () => {},
    );
  }, [chatId, latestFromUser, router, unread]);

  function markDone() {
    if (!latestFromUser) return;

    startMarking(async () => {
      const result = await markSupportDoneAction(chatId, latestFromUser);

      if (result.ok) toast.success("Marked as done.");
      else toast.error(result.error);

      changed();
    });
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">{title}</h2>
          <p className="truncate text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {waiting ? (
          <Button
            variant="outline"
            size="sm"
            onClick={markDone}
            pending={marking}
            pendingLabel="Marking…"
          >
            <Check /> Mark as done
          </Button>
        ) : null}
      </div>

      <ChatThread
        thread={thread}
        sender={sender}
        forMonitor
        imageBase="/system/support/images"
        empty={null}
      />
    </>
  );
}
