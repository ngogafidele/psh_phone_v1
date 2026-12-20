import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import type { StatusTone } from "@/lib/status-tones";

/**
 * Soft tint with the -strong shade on top, so every tone clears 4.5:1, and the
 * word is always there: colour is never the only signal (MASTER §6.4).
 */
const TONE_CLASSES: Record<StatusTone, string> = {
  success: "bg-success-soft text-success-strong",
  warning: "bg-warning-soft text-warning-strong",
  danger: "bg-danger-soft text-danger-strong",
  info: "bg-info-soft text-info-strong",
  neutral: "border border-border bg-muted text-foreground",
};

export function StatusBadge({
  tone,
  icon: Icon,
  children,
  className,
}: {
  tone: StatusTone;
  /** Optional leading icon, e.g. a clock for Overdue. Decorative. */
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      data-slot="status-badge"
      className={cn(
        "inline-flex h-6 w-fit shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium whitespace-nowrap",
        TONE_CLASSES[tone],
        className,
      )}
    >
      {Icon ? <Icon className="size-3.5 shrink-0" aria-hidden /> : null}
      {children}
    </span>
  );
}
