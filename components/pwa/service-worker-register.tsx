"use client";

import { useEffect } from "react";

import { captureInstallPrompt } from "@/lib/pwa/install-prompt";

/**
 * Registers the service worker (public/sw.js) and starts listening for the
 * browser's install prompt. Mounted once, in the root layout. Renders nothing.
 *
 * Production only: in development a service worker would serve stale files
 * between edits.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    const stopCapturing = captureInstallPrompt();

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Without it the site works exactly as before, only without the
        // offline page and the cached app files.
      });
    }

    return stopCapturing;
  }, []);

  return null;
}
