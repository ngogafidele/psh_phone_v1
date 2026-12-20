"use client";

import * as Sentry from "@sentry/nextjs";
import { RotateCcw } from "lucide-react";
import { useEffect } from "react";

import { ErrorState } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";

/** Any page outside a school or the System Monitor area (sign-in pages, "/"). */
export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Page failed to load", error.digest);
    // A server error arrives with a digest and was reported on the server.
    if (!error.digest) Sentry.captureException(error);
  }, [error]);

  return (
    <main id="main" tabIndex={-1} className="flex flex-1 items-center px-4 py-16">
      <ErrorState
        className="mx-auto w-full max-w-md"
        title="This page could not be loaded"
        description="The connection may be slow or the server busy. Try again in a moment."
        action={
          <Button variant="outline" onClick={reset}>
            <RotateCcw /> Try again
          </Button>
        }
      />
    </main>
  );
}
