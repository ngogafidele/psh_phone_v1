"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { SUPPORT_POLL_MS } from "@/lib/support";

/**
 * Runs `run` when a page opens and whenever the user moves to another page:
 * the database is awake for the page then, so asking costs almost nothing
 * (2026-12-15: no checks on a timer, so Neon can scale to zero while a page
 * is merely left open). With `repeat`, as while a chat is open, it also runs
 * every 30 seconds and on coming back to the tab, never in a hidden tab.
 * Never while the last run is still going. Memoise `run`: a new one starts
 * over at once, which is how opening the chat loads it immediately.
 */
export function useSupportCheck(run: () => Promise<void>, { repeat }: { repeat: boolean }) {
  // The school and system layouts stay mounted across pages, so the page is
  // told by its path.
  const pathname = usePathname();

  useEffect(() => {
    let busy = false;

    async function tick() {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;

      try {
        await run();
      } catch {
        // A missed check is not worth a message; the next one follows.
      } finally {
        busy = false;
      }
    }

    void tick();
    if (!repeat) return;

    const timer = setInterval(tick, SUPPORT_POLL_MS);
    document.addEventListener("visibilitychange", tick);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [run, repeat, pathname]);
}

/** Told to the window when a monitor answers a chat or marks one done, so the badge follows at once. */
export const SUPPORT_CHANGED_EVENT = "support-changed";

/** GETs JSON, or throws. */
export async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(25_000) });

  if (!response.ok) throw new Error(`GET ${url}: ${response.status}`);

  return (await response.json()) as T;
}
