"use client";

import { useEffect } from "react";

/**
 * While `dirty`, asks before the page is left (MASTER §8, audit SD-17/SD-45):
 *
 * - a reload, a closed tab or a typed address: the browser's own prompt
 *   (`beforeunload`);
 * - a click on any link inside the app (term links, breadcrumbs, the sidebar,
 *   a stat card): a confirm, caught on the document before Next's Link sees
 *   the click, so "Cancel" leaves the person exactly where they were.
 *
 * Only subscribes to the browser; it sets no state.
 */
export function useUnsavedGuard(
  dirty: boolean,
  message = "You have unsaved changes. Leave this page without saving them?",
) {
  useEffect(() => {
    if (!dirty) return;

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };

    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; // new tab or window

      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.target && link.target !== "_self") return;
      if (link.hasAttribute("download")) return;

      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // A link to a spot on this same page does not leave it.
      if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash) return;

      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);

    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, message]);
}
