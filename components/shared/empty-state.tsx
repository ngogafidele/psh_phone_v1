import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Empty states are actionable, never a bare "no data" line: the action that
 * would fill the page sits inside the state itself.
 */
export function EmptyState({
  title,
  description,
  Icon,
  action,
  className,
}: {
  title: string;
  description?: string;
  Icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        "items-center gap-3 border border-dashed border-input px-4 py-8 text-center ring-0 sm:px-6 sm:py-12",
        className,
      )}
    >
      {Icon ? (
        <span className="flex size-11 items-center justify-center rounded-full bg-secondary text-muted-foreground">
          <Icon className="size-5" aria-hidden />
        </span>
      ) : null}

      <div className="space-y-1">
        <p className="text-base font-medium text-foreground">{title}</p>
        {description ? (
          <p className="mx-auto max-w-sm text-sm text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>

      {action ? <div className="pt-1">{action}</div> : null}
    </Card>
  );
}
