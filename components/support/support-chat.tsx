"use client";

import { LifeBuoy } from "lucide-react";
import { useCallback, useRef, useState } from "react";

import { ChatThread } from "@/components/support/chat-thread";
import { CountBadge } from "@/components/support/count-badge";
import { useChatSender } from "@/components/support/use-chat-sender";
import { fetchJson, useSupportCheck } from "@/components/support/use-poll";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { markSupportReadAction, sendSupportMessageAction } from "@/lib/actions/support";
import { SUPPORT_RETENTION_DAYS, type SupportThread } from "@/lib/support";

/**
 * A school user's chat with the System Monitors: the Support button in the
 * school header, its count of unseen replies, and the chat in a side panel.
 * The count is asked for when a page opens or changes; the chat, while open,
 * every 30 seconds.
 *
 * Everything is fetched after the page has rendered, so a slow or failing
 * Support never holds up or breaks the page under it.
 */
export function SupportChat({ schoolId }: { schoolId: string }) {
  const [open, setOpen] = useState(false);
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [failed, setFailed] = useState(false);
  const [unread, setUnread] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const check = useCallback(async () => {
    const base = `/schools/${schoolId}/support`;

    if (!open) {
      setUnread((await fetchJson<{ count: number }>(`${base}/unread`)).count);
      return;
    }

    let next: SupportThread;

    try {
      next = await fetchJson<SupportThread>(`${base}/messages`);
    } catch {
      setFailed(true);
      return;
    }

    setFailed(false);
    setThread(next);

    const latestReply = next.messages.findLast((message) => message.fromMonitor);

    if (next.unread > 0 && latestReply) {
      await markSupportReadAction(schoolId, latestReply.id);
    }

    setUnread(0);
  }, [open, schoolId]);

  useSupportCheck(check, { repeat: open });

  const sender = useChatSender(
    (formData) => {
      formData.set("pagePath", window.location.pathname);
      return sendSupportMessageAction(schoolId, formData);
    },
    () => void check().catch(() => {}),
  );

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            className="relative max-sm:px-2.5 pointer-coarse:min-w-11"
            aria-label={
              unread > 0 ? `Support, ${unread} new ${unread === 1 ? "reply" : "replies"}` : "Support"
            }
          />
        }
      >
        <LifeBuoy />
        <span className="hidden sm:inline">Support</span>
        {open ? null : <CountBadge count={unread} />}
      </SheetTrigger>

      <SheetContent
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
        // Ready to type, except by touch, where the keyboard would cover the chat.
        initialFocus={(openedBy) => (openedBy === "touch" ? true : inputRef.current)}
      >
        <SheetHeader className="border-b border-border pr-14">
          <SheetTitle>Support</SheetTitle>
          <SheetDescription>
            A System Monitor answers here as soon as they can. Messages disappear after{" "}
            {SUPPORT_RETENTION_DAYS} days.
          </SheetDescription>
        </SheetHeader>

        {failed ? (
          <p role="alert" className="bg-warning-soft px-4 py-2 text-sm text-warning-strong">
            The chat could not be updated. Trying again shortly.
          </p>
        ) : null}

        <ChatThread
          thread={thread ?? { messages: [], otherReadUpTo: null, unread: 0 }}
          sender={sender}
          forMonitor={false}
          imageBase={`/schools/${schoolId}/support/images`}
          inputRef={inputRef}
          empty={
            <p className="py-8 text-center text-sm text-muted-foreground">
              {thread
                ? "Stuck on something? Write what you were trying to do and what happened. A screenshot helps."
                : failed
                  ? "Your messages will show here once the chat loads."
                  : "Loading your messages…"}
            </p>
          }
        />
      </SheetContent>
    </Sheet>
  );
}
