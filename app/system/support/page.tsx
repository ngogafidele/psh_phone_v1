import { ArrowLeft, MessagesSquare } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { AutoRefresh } from "@/components/messaging/auto-refresh";
import { EmptyState } from "@/components/shared/empty-state";
import { MonitorChat } from "@/components/support/monitor-chat";
import { chatSubtitle, SupportInbox } from "@/components/support/support-inbox";
import { Card } from "@/components/ui/card";
import { requireSystemMonitor } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { listSupportChats } from "@/lib/queries/support";
import { SUPPORT_POLL_MS, SUPPORT_RETENTION_DAYS } from "@/lib/support";
import { readThread } from "@/lib/support-store";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Support",
};

/** Every school's support chats, shared by all System Monitors (`?chat=` is the open one). */
export default async function SupportPage({ searchParams }: PageProps<"/system/support">) {
  // The /system layout already refuses anyone but a System Monitor (404);
  // re-checked here so the page never depends on it.
  await requireSystemMonitor();

  const { chat: requested } = await searchParams;
  const chatId = typeof requested === "string" ? requested : null;

  const [chats, thread] = await Promise.all([
    listSupportChats(),
    chatId ? readThread(prisma, { chatId }, true) : null,
  ]);
  // Absent from the list once its last message has disappeared.
  const chat = chats.find((candidate) => candidate.id === chatId) ?? null;

  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto w-full max-w-[96rem] flex-1 space-y-4 px-4 py-6 md:px-6"
    >
      {/* Only while a chat is open (2026-12-15), so the inbox left on screen
          lets the database scale to zero: steady at 30 seconds, and at once
          on coming back to the tab. */}
      <AutoRefresh active={Boolean(chat && thread)} intervalMs={SUPPORT_POLL_MS} />

      {/* Left out on a phone while a chat is open, so the box to write in is on screen. */}
      <div className={cn("space-y-4", chatId && "max-lg:hidden")}>
        <Breadcrumbs items={[{ label: "Schools", href: "/system" }, { label: "Support" }]} />
        <PageHeader
          title="Support"
          description={`Messages from school users, shared by all System Monitors. They disappear after ${SUPPORT_RETENTION_DAYS} days.`}
        />
      </div>

      {chats.length === 0 ? (
        <EmptyState
          title="No messages"
          description="When someone in a school writes to Support, their chat shows here."
          Icon={MessagesSquare}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
          {/* One at a time on a phone: the list, or the open chat. */}
          <Card
            className={cn(
              "gap-0 self-start overflow-y-auto p-0 lg:max-h-[calc(100dvh-14rem)]",
              chatId && "max-lg:hidden",
            )}
          >
            <SupportInbox chats={chats} selectedId={chat?.id ?? null} />
          </Card>

          <div className={cn("min-w-0 space-y-2", !chatId && "max-lg:hidden")}>
            {chatId ? (
              <Link
                href="/system/support"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
              >
                <ArrowLeft className="size-4" aria-hidden /> All chats
              </Link>
            ) : null}

            {chat && thread ? (
              <Card className="h-[calc(100dvh-11rem)] min-h-80 gap-0 p-0 lg:h-[calc(100dvh-14rem)]">
                <MonitorChat
                  key={chat.id}
                  chatId={chat.id}
                  title={chat.userName}
                  subtitle={chatSubtitle(chat)}
                  thread={thread}
                  waiting={chat.waitingSince !== null}
                />
              </Card>
            ) : (
              <EmptyState
                title={chatId ? "Nothing left in this chat" : "Choose a chat"}
                description={
                  chatId
                    ? `Its messages have disappeared, as they do after ${SUPPORT_RETENTION_DAYS} days.`
                    : "Those waiting for an answer come first."
                }
                Icon={MessagesSquare}
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
