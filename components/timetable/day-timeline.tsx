import { Coffee } from "lucide-react";

import { formatMinute, slotsOf, type DayPlan } from "@/lib/bell-schedule";
import { cn } from "@/lib/utils";

/**
 * One day's periods and breaks, each with its times, worked out from the plan
 * (`slotsOf`); nothing here is stored. Used on the Timetable page and as the
 * live preview while a schedule is edited.
 */
export function DayTimeline({
  periodMinutes,
  day,
  className,
}: {
  periodMinutes: number;
  day: DayPlan;
  className?: string;
}) {
  const slots = slotsOf(periodMinutes, day);

  return (
    <ol className={cn("divide-y divide-border rounded-lg ring-1 ring-border", className)}>
      {slots.map((slot) => (
        <li
          key={slot.kind === "period" ? `p${slot.number}` : `b${slot.start}`}
          className={cn(
            "flex items-center justify-between gap-3 px-3 py-1.5 text-sm",
            slot.kind === "break" && "bg-secondary/60 text-muted-foreground",
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {slot.kind === "period" ? (
              <span className="font-medium">Period {slot.number}</span>
            ) : (
              <>
                <Coffee aria-hidden className="size-3.5 shrink-0" />
                <span className="truncate">{slot.name}</span>
              </>
            )}
          </span>
          <span className="shrink-0 tabular-nums">
            {formatMinute(slot.start)}–{formatMinute(slot.end)}
          </span>
        </li>
      ))}
    </ol>
  );
}
