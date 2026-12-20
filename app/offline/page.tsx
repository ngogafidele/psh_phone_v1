import type { Metadata } from "next";

import { TryAgainButton } from "@/components/pwa/try-again-button";
import { APP_NAME } from "@/lib/constants";

export const metadata: Metadata = {
  title: "No connection",
};

/** Static, so the service worker can keep a copy from the moment it installs. */
export const dynamic = "force-static";

/**
 * Shown by the service worker (public/sw.js) in place of a page that could not
 * be loaded because the phone or computer has no connection. Styled inline as
 * well as with classes, so it still reads well if the stylesheet was never
 * cached. It holds no school data.
 */
export default function OfflinePage() {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="flex flex-1 items-center justify-center px-4 py-16"
      style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center", padding: "64px 16px" }}
    >
      <div
        className="w-full max-w-sm space-y-4 text-center"
        style={{ width: "100%", maxWidth: 384, textAlign: "center", fontFamily: "system-ui, sans-serif" }}
      >
        <h1 className="text-xl font-semibold" style={{ fontSize: 20, fontWeight: 600, margin: "0 0 8px" }}>
          You are offline
        </h1>
        <p className="text-sm text-muted-foreground" style={{ fontSize: 14, color: "#475569", margin: "0 0 16px" }}>
          {APP_NAME} could not reach the internet, so this page could not be opened. Nothing was
          saved or sent. Check your mobile data or Wi-Fi, then try again.
        </p>
        <TryAgainButton />
      </div>
    </main>
  );
}
