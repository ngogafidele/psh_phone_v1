"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/** Give up after this long, so a navigation that never lands never leaves a bar. */
const GIVE_UP_MS = 20_000;

/**
 * A thin bar across the top of the screen from the moment an in-app link is
 * tapped until the next page arrives (MASTER §9: feedback within 100 ms).
 *
 * On a slow connection the database can take seconds to answer; without this
 * a tap looked like it did nothing (audit SH-03). It covers every page,
 * including those that deliberately have no loading.tsx: a loading shell would
 * stream a 200 before the page could answer 404 for another school's record.
 *
 * Listens on the document in the bubble phase, after Next's Link has handled
 * the click; a click the unsaved-changes guard cancelled never gets here.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const here = `${pathname}?${searchParams.toString()}`;
  // Where the bar was started from. It shows only while we are still there,
  // so arriving anywhere else ends it without an effect setting state.
  const [startedAt, setStartedAt] = useState<string | null>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return;

      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // Route Handlers (downloads, PDFs) are not page navigations.
      if (/\/(export|download|report|report-cards|slip|contract)(\/|$)/.test(url.pathname)) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;

      const from = `${window.location.pathname}?${new URLSearchParams(window.location.search).toString()}`;
      setStartedAt(from);
      window.setTimeout(() => setStartedAt((current) => (current === from ? null : current)), GIVE_UP_MS);
    };

    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  if (startedAt !== here) {
    return null;
  }

  return (
    <div
      data-print="hide"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-1 overflow-hidden bg-primary/20"
    >
      {/* With reduced motion: a still, full-width bar instead of a moving one. */}
      <div className="h-full w-1/3 animate-[nav-progress_1.1s_ease-in-out_infinite] bg-primary motion-reduce:w-full motion-reduce:animate-none" />
      <span role="status" className="sr-only">
        Loading page…
      </span>
    </div>
  );
}
