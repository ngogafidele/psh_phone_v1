import { ArrowRight, ChevronRight } from "lucide-react";
import Link from "next/link";

import type { Feature } from "@/lib/features";
import { featureHref } from "@/lib/features";
import { cn } from "@/lib/utils";

/**
 * One feature on the school dashboard.
 *
 * Cards are white with a thin accent bar and a tinted icon chip — the spec asks
 * for subtle colour accents, not a wall of full-colour tiles.
 *
 * On a phone it is a compact row (icon, name, one line, count, chevron; at
 * least 72 px), so seven features fit in about two screens instead of four
 * (DB-08). From `sm` it is the full card.
 *
 * Only features this user is offered reach here (`getFeatureNav`): one not
 * built yet, or switched off for the school, has no card at all.
 */
export function FeatureCard({
  feature,
  schoolId,
  href,
  stat,
}: {
  feature: Feature;
  schoolId: string;
  /** Overrides the feature's own page, e.g. a staff member's own profile. */
  href?: string;
  stat?: string;
}) {
  return (
    <Link
      href={href ?? featureHref(schoolId, feature.key)}
      className="group/feature relative flex min-h-18 w-full items-center gap-3 overflow-hidden rounded-xl bg-card p-3 pt-4 ring-1 ring-border transition-all outline-none hover:ring-2 hover:ring-primary/40 focus-visible:ring-2 focus-visible:ring-ring sm:h-full sm:flex-col sm:items-stretch sm:gap-4 sm:p-5 sm:pt-6"
    >
      <span
        aria-hidden
        className={cn("absolute inset-x-0 top-0 h-1", feature.accent.bar)}
      />

      <div className="flex shrink-0 items-start justify-between gap-3">
        <span
          aria-hidden
          className={cn(
            "flex size-10 items-center justify-center rounded-lg",
            feature.accent.icon,
          )}
        >
          <feature.Icon className="size-5" />
        </span>

        <ArrowRight
          aria-hidden
          className="hidden size-4 text-muted-foreground transition-transform group-hover/feature:translate-x-0.5 group-hover/feature:text-primary sm:block"
        />
      </div>

      <div className="min-w-0 flex-1 space-y-0.5 sm:flex-none sm:space-y-1">
        <h3 className="text-base font-semibold tracking-tight">{feature.name}</h3>
        <p className="line-clamp-1 text-sm text-muted-foreground sm:line-clamp-none">
          {feature.description}
        </p>
        {stat ? (
          <p className="text-sm font-medium text-foreground sm:hidden">{stat}</p>
        ) : null}
      </div>

      {stat ? (
        <p className="mt-auto hidden border-t border-border pt-3 text-sm font-medium text-foreground sm:block">
          {stat}
        </p>
      ) : null}

      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground sm:hidden" />
    </Link>
  );
}
