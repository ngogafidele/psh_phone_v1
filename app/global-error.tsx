"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

/**
 * Shown only if the root layout itself fails, so it brings its own <html> and
 * cannot rely on the app's stylesheet: plain inline styles in the brand colours.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Application failed to load", error.digest);
    // A server error arrives with a digest and was reported on the server.
    if (!error.digest) Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: "16px",
          background: "#f8fafc",
          color: "#0f172a",
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
        }}
      >
        <main style={{ maxWidth: 360, textAlign: "center" }}>
          <h1 style={{ fontSize: 20, margin: "0 0 8px" }}>Prime School Hub could not load</h1>
          <p style={{ fontSize: 14, color: "#475569", margin: "0 0 20px" }}>
            The connection may be slow or the server busy. Try again in a moment.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              minHeight: 44,
              padding: "0 20px",
              border: 0,
              borderRadius: 8,
              background: "#2563eb",
              color: "#ffffff",
              fontSize: 15,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
