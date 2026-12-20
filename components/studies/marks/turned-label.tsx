import type { ReactNode } from "react";

/**
 * A column heading written vertically, reading upwards (a TVET module's name
 * on the marksheet and Results, 2026-12-17), so a long name costs height, not
 * width; past about 11rem it wraps onto a second line beside the first.
 */
export function TurnedLabel({ children }: { children: ReactNode }) {
  return (
    <span className="inline-block max-h-44 rotate-180 text-left leading-tight whitespace-normal [writing-mode:vertical-rl]">
      {children}
    </span>
  );
}
