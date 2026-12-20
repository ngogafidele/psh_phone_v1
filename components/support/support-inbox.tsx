import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { formatDateTime, formatNumber, SCHOOL_ROLE_LABELS } from "@/lib/format";
import type { SupportInboxChat } from "@/lib/queries/support";
import { isLate } from "@/lib/support";
import { cn } from "@/lib/utils";

/** "Kigali Heights Academy · Staff", for the list and the open chat alike. */
export function chatSubtitle(chat: SupportInboxChat) {
  return `${chat.school.name} · ${chat.role ? SCHOOL_ROLE_LABELS[chat.role] : "No longer in this school"}`;
}

function Standing({ chat }: { chat: SupportInboxChat }) {
  if (chat.waitingSince) {
    const late = isLate(chat.waitingSince);

    return (
      <span
        className={cn("text-xs font-medium", late ? "text-danger-strong" : "text-warning-strong")}
      >
        Waiting since {formatDateTime(chat.waitingSince)}
        {late ? ". Disappears soon." : ""}
      </span>
    );
  }

  return (
    <span className="text-xs text-muted-foreground">
      {chat.latest.fromMonitor ? "Answered" : "Done"} · {formatDateTime(chat.latestAt)}
    </span>
  );
}

/** The monitors' list of chats, every school's together. */
export function SupportInbox({
  chats,
  selectedId,
}: {
  chats: SupportInboxChat[];
  selectedId: string | null;
}) {
  return (
    <ul className="divide-y divide-border">
      {chats.map((chat) => (
        <li key={chat.id}>
          <Link
            href={`/system/support?chat=${chat.id}`}
            aria-current={chat.id === selectedId ? "true" : undefined}
            className={cn(
              "block space-y-1 px-4 py-3 transition-colors outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              chat.id === selectedId && "bg-secondary",
            )}
          >
            <span className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{chat.userName}</span>
              {chat.unread > 0 ? <Badge>{formatNumber(chat.unread)} new</Badge> : null}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {chatSubtitle(chat)}
            </span>
            <span className="block truncate text-sm">
              {chat.latest.fromMonitor ? "Reply: " : ""}
              {chat.latest.preview}
            </span>
            <Standing chat={chat} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
