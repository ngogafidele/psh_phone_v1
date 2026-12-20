import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";

import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Failure state for a page or a section within one. Deliberately says nothing
 * about the underlying cause — error details stay on the server.
 */
export function ErrorState({
  title = "Something went wrong",
  description = "This content could not be loaded. Try again in a moment.",
  action,
  className,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        "items-center gap-3 border border-danger/25 bg-danger-soft px-4 py-8 text-center ring-0 sm:px-6 sm:py-12",
        className,
      )}
    >
      <span className="flex size-11 items-center justify-center rounded-full bg-card text-danger-strong">
        <AlertTriangle className="size-5" aria-hidden />
      </span>

      <div className="space-y-1">
        <p className="text-base font-medium text-foreground">{title}</p>
        <p className="mx-auto max-w-sm text-sm text-foreground">
          {description}
        </p>
      </div>

      {action ? <div className="pt-1">{action}</div> : null}
    </Card>
  );
}
