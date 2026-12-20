import { ChevronRight, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// Text and glyphs sit on a soft tint, so they use the -strong shade: the
// spec's mid-tones do not clear 4.5:1 against their own tint.
const TONES = {
  default: "bg-secondary text-muted-foreground",
  primary: "bg-primary-soft text-primary",
  success: "bg-success-soft text-success-strong",
  warning: "bg-warning-soft text-warning-strong",
  danger: "bg-danger-soft text-danger-strong",
  info: "bg-info-soft text-info-strong",
} as const;

export type StatTone = keyof typeof TONES;

/**
 * Single figure with a label, for overview rows (Total Students, Average
 * Discipline Points, and so on). Values are always computed on the server and
 * handed in — this component does no arithmetic.
 *
 * With `href` the whole card is a link (to the list the figure counts), and a
 * chevron says so (MASTER §6.5).
 */
export function StatCard({
  label,
  value,
  hint,
  Icon,
  tone = "default",
  href,
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  Icon?: LucideIcon;
  tone?: StatTone;
  href?: string;
  className?: string;
}) {
  const body = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-medium break-words text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold tracking-tight tabular-nums md:text-3xl">
          {value}
        </p>
        {hint ? (
          <p className="text-xs font-medium break-words text-muted-foreground">{hint}</p>
        ) : null}
      </div>

      {href ? (
        <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      ) : Icon ? (
        // Two cards share a phone's width, so the icon waits for more room.
        <span
          className={cn(
            "hidden size-9 shrink-0 items-center justify-center rounded-lg sm:flex",
            TONES[tone],
          )}
        >
          <Icon className="size-4.5" aria-hidden />
        </span>
      ) : null}
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className={cn(
          "block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          className,
        )}
      >
        <Card className="h-full px-4 transition-colors hover:border-primary/40 hover:bg-primary-soft/40">
          {body}
        </Card>
      </Link>
    );
  }

  return <Card className={cn("px-4", className)}>{body}</Card>;
}

export function StatCardSkeleton() {
  return (
    <Card className="px-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-7 w-16" />
        </div>
        <Skeleton className="size-9 rounded-lg" />
      </div>
    </Card>
  );
}

/** Responsive row of stat cards: two across on a phone, four on desktop. */
export function StatGrid({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4", className)}>
      {children}
    </div>
  );
}
