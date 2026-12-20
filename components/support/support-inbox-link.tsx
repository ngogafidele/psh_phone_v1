"use client";

import { LifeBuoy } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { CountBadge } from "@/components/support/count-badge";
import { fetchJson, SUPPORT_CHANGED_EVENT, useSupportCheck } from "@/components/support/use-poll";
import { Button } from "@/components/ui/button";

/**
 * A System Monitor's way to the support chats, with how many wait for an
 * answer: counted when a page opens or changes, and after answering a chat.
 */
export function SupportInboxLink() {
  const [waiting, setWaiting] = useState(0);

  const check = useCallback(async () => {
    setWaiting((await fetchJson<{ count: number }>("/system/support/waiting")).count);
  }, []);

  useSupportCheck(check, { repeat: false });

  useEffect(() => {
    const recount = () => void check().catch(() => {});

    window.addEventListener(SUPPORT_CHANGED_EVENT, recount);
    return () => window.removeEventListener(SUPPORT_CHANGED_EVENT, recount);
  }, [check]);

  return (
    <Button
      variant="ghost"
      nativeButton={false}
      className="relative max-sm:px-2.5 pointer-coarse:min-w-11"
      render={
        <Link
          href="/system/support"
          aria-label={
            waiting > 0
              ? `Support, ${waiting} ${waiting === 1 ? "chat" : "chats"} waiting for an answer`
              : "Support"
          }
        />
      }
    >
      <LifeBuoy />
      <span className="hidden sm:inline">Support</span>
      <CountBadge count={waiting} />
    </Button>
  );
}
