"use client";

import * as Sentry from "@sentry/nextjs";
import { RotateCcw } from "lucide-react";
import { useEffect } from "react";

import { ErrorState } from "@/components/shared/error-state";
import { Button } from "@/components/ui/button";

export default function SystemError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The digest is the only safe handle on the server-side error; the message
    // itself stays on the server.
    console.error("Failed to load schools", error.digest);
    // A server error arrives with a digest and was reported on the server.
    if (!error.digest) Sentry.captureException(error);
  }, [error]);

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-3xl px-4 py-16 md:px-6">
      <ErrorState
        title="Could not load schools"
        description="The school list is temporarily unavailable. Try again in a moment."
        action={
          <Button variant="outline" onClick={reset}>
            <RotateCcw /> Try again
          </Button>
        }
      />
    </main>
  );
}
