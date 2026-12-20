"use client";

import * as Sentry from "@sentry/nextjs";
import { RotateCcw } from "lucide-react";
import { useEffect } from "react";

import { ErrorState } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";

export default function SchoolError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("School workspace failed to load", error.digest);
    // A server error arrives with a digest and was reported on the server.
    if (!error.digest) Sentry.captureException(error);
  }, [error]);

  return (
    <main id="main" tabIndex={-1} className="px-4 py-16 sm:px-6 lg:px-8">
      <ErrorState
        title="This page could not be loaded"
        description="The connection may be slow or the server busy. Nothing you saved is lost. Try again in a moment."
        action={
          <Button variant="outline" onClick={reset}>
            <RotateCcw /> Try again
          </Button>
        }
      />
    </main>
  );
}
