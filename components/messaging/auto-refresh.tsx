"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";

/** The longest wait between refreshes once backing off. */
const MAX_INTERVAL_MS = 30_000;

/**
 * Re-renders the page from the server while `active`, so a broadcast's
 * progress moves on its own. Sending runs after the response that started it,
 * and there is no push channel back — polling the page is the whole
 * mechanism, and it stops as soon as nothing is left in flight.
 *
 * Kind to a slow connection (MS-06, MS-25): no refresh while the tab is
 * hidden, none while the last one is still loading, and the wait grows by half
 * each time, from `intervalMs` up to 30 s. Coming back to the tab refreshes at
 * once and starts the wait over.
 */
export function AutoRefresh({
  active,
  intervalMs = 4000,
}: {
  active: boolean;
  intervalMs?: number;
}) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const busy = useRef(false);

  useEffect(() => {
    busy.current = refreshing;
  }, [refreshing]);

  useEffect(() => {
    if (!active) return;

    let delay = intervalMs;
    let timer: ReturnType<typeof setTimeout> | null = null;

    function refresh() {
      if (document.visibilityState !== "visible" || busy.current) return;
      busy.current = true;
      startTransition(() => router.refresh());
    }

    function schedule() {
      timer = setTimeout(() => {
        refresh();
        delay = Math.min(Math.round(delay * 1.5), MAX_INTERVAL_MS);
        schedule();
      }, delay);
    }

    function onVisible() {
      if (document.visibilityState !== "visible") return;
      if (timer) clearTimeout(timer);
      delay = intervalMs;
      refresh();
      schedule();
    }

    schedule();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active, intervalMs, router]);

  return null;
}
