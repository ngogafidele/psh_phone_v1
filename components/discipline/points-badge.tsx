import { CircleCheck, OctagonAlert } from "lucide-react";

import { StatusBadge } from "@/components/shared/status-badge";
import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";
import type { DecisionStanding } from "@/lib/discipline";
import { cn } from "@/lib/utils";

/**
 * A term score, always shown against the 40 it started from.
 *
 * Bands are presentational only — nothing branches on them. They exist so a
 * roster sorted lowest-first reads at a glance.
 */
export function pointsTone(current: number) {
  const ratio = current / DISCIPLINE_STARTING_POINTS;

  if (ratio >= 0.9) return "text-success-strong";
  if (ratio >= 0.75) return "text-foreground";
  if (ratio >= 0.5) return "text-warning-strong";
  return "text-danger-strong";
}

export function pointsBarTone(current: number) {
  const ratio = current / DISCIPLINE_STARTING_POINTS;

  if (ratio >= 0.9) return "bg-success";
  if (ratio >= 0.75) return "bg-primary";
  if (ratio >= 0.5) return "bg-warning";
  return "bg-danger";
}

export function PointsBadge({
  current,
  className,
}: {
  current: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "font-semibold tabular-nums",
        pointsTone(current),
        className,
      )}
    >
      {current}
      <span className="font-normal text-muted-foreground">
        {" / "}
        {DISCIPLINE_STARTING_POINTS}
      </span>
    </span>
  );
}

/**
 * Decorative: the figure is always stated in text alongside. With `redLine`,
 * a tick marks where the school's red line falls (2026-11-28).
 */
export function PointsBar({
  current,
  redLine = null,
}: {
  current: number;
  redLine?: number | null;
}) {
  const percent = Math.round((current / DISCIPLINE_STARTING_POINTS) * 100);

  return (
    <div aria-hidden className="relative">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
        <div
          className={cn("h-full", pointsBarTone(current))}
          style={{ width: `${percent}%` }}
        />
      </div>
      {redLine !== null ? (
        <span
          className="absolute -top-1 h-3.5 w-0.5 -translate-x-1/2 rounded-full bg-danger-strong"
          style={{ left: `${(redLine / DISCIPLINE_STARTING_POINTS) * 100}%` }}
        />
      ) : null}
    </div>
  );
}

/**
 * A student under the school's red line this term (2026-11-28). Always the
 * words with the colour, so it never rests on colour alone.
 */
export function RedLineBadge({ className }: { className?: string }) {
  return (
    <StatusBadge tone="danger" icon={OctagonAlert} className={className}>
      Below red line
    </StatusBadge>
  );
}

/**
 * Where a student below the red line stands this term (2026-11-28): waiting
 * for a decision (danger), or with one taken (warning, still below the line).
 * Nothing for a student who is not below it.
 */
export function DecisionStandingBadge({
  standing,
  className,
}: {
  standing: DecisionStanding;
  className?: string;
}) {
  if (standing === "clear") {
    return null;
  }

  return standing === "needs-decision" ? (
    <StatusBadge tone="danger" icon={OctagonAlert} className={className}>
      Needs a decision
    </StatusBadge>
  ) : (
    <StatusBadge tone="warning" icon={CircleCheck} className={className}>
      Decision taken
    </StatusBadge>
  );
}
