import { ArrowRight, Users } from "lucide-react";
import Link from "next/link";

import { StatusBadge } from "@/components/shared/status-badge";
import { formatNumber } from "@/lib/format";
import type { ClassWithCounts } from "@/lib/queries/students";

export function ClassCard({
  schoolId,
  physicalClass,
  academicYearName,
  href,
}: {
  schoolId: string;
  physicalClass: ClassWithCounts;
  academicYearName: string | null;
  /** Where the card leads; the class roster under Students unless given. */
  href?: string;
}) {
  const { studentCount, capacity, boys, girls } = physicalClass;
  const fillRatio = capacity > 0 ? Math.min(studentCount / capacity, 1) : 0;
  const full = studentCount >= capacity;
  // students-list.md: primary below 90%, warning from 90%, danger when full.
  const nearlyFull = !full && fillRatio >= 0.9;

  return (
    <Link
      href={href ?? `/schools/${schoolId}/students/classes/${physicalClass.id}`}
      className="group/class flex w-full flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-border transition-all outline-none hover:ring-2 hover:ring-primary/40 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="text-base font-semibold tracking-tight break-words">
            {physicalClass.name}
          </h3>
          <p className="text-sm text-muted-foreground">
            {physicalClass.level}
            {academicYearName ? ` · ${academicYearName}` : ""}
          </p>
        </div>

        <ArrowRight
          aria-hidden
          className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover/class:translate-x-0.5 group-hover/class:text-primary"
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between text-sm">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Users className="size-4" aria-hidden />
            <span className="font-medium text-foreground tabular-nums">
              {formatNumber(studentCount)}
            </span>
            of {formatNumber(capacity)}
          </span>

          {full ? (
            <StatusBadge tone="danger">
              Full
            </StatusBadge>
          ) : null}
        </div>

        {/* Capacity is also stated in words above, so the bar is decorative. */}
        <div
          aria-hidden
          className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
        >
          <div
            className={full ? "h-full bg-danger" : nearlyFull ? "h-full bg-warning" : "h-full bg-primary"}
            style={{ width: `${Math.round(fillRatio * 100)}%` }}
          />
        </div>
      </div>

      <div className="mt-auto flex items-center gap-3 border-t border-border pt-3 text-sm text-muted-foreground">
        <span>
          <span className="font-medium text-foreground tabular-nums">
            {formatNumber(boys)}
          </span>{" "}
          boys
        </span>
        <span aria-hidden className="text-border">
          |
        </span>
        <span>
          <span className="font-medium text-foreground tabular-nums">
            {formatNumber(girls)}
          </span>{" "}
          girls
        </span>
      </div>
    </Link>
  );
}
