// Relative rather than the "@/" alias so this pure-logic module can also be
// imported by the verification script, which runs under plain node without the
// bundler's path mapping.
import { DISCIPLINE_STARTING_POINTS } from "./constants.ts";

/**
 * The 40-point arithmetic, with no database in sight.
 *
 * §13 asks for these calculations to be centralised rather than repeated across
 * pages. Keeping them free of Prisma means they can also be exercised directly,
 * without a database round trip standing between a rule and its test.
 */

export type StudentPoints = {
  startingPoints: number;
  deducted: number;
  current: number;
};

/** A term score is derived from its records, never stored as a running total. */
export function pointsFromDeductions(deducted: number): StudentPoints {
  return {
    startingPoints: DISCIPLINE_STARTING_POINTS,
    deducted,
    // Floored at zero: conduct does not run into negative numbers.
    current: Math.max(DISCIPLINE_STARTING_POINTS - deducted, 0),
  };
}

/** §13: the average of current scores, to one decimal place. */
export function averageOfPoints(scores: number[]): number | null {
  if (scores.length === 0) {
    return null;
  }

  const total = scores.reduce((sum, score) => sum + score, 0);

  return Math.round((total / scores.length) * 10) / 10;
}

/**
 * The school's red line (2026-11-28): the term score a student must not go
 * under. Below means under it; on the line is still fine. Null is no line.
 * Derived on every read from the score, so it follows edits and deletions.
 */
export function isBelowRedLine(current: number, redLine: number | null): boolean {
  return redLine !== null && current < redLine;
}

/**
 * Where a student stands against the red line in a term (2026-11-28):
 *
 * - "clear": not below the line;
 * - "needs-decision": below it, and either no decision stands for the term or
 *   they have lost more points since the latest one (the user's choice: a new
 *   decision on further loss);
 * - "decided": below it, with a decision taken at these points or more.
 *
 * `lastDecisionPoints` is `pointsAtDecision` of the latest decision standing
 * (not deleted) for the student in the term, or null when there is none.
 *
 * `openProposals` counts the student's violations this term that came with
 * a decision not yet answered (2026-11-28): any one of them means a decision
 * is needed, whatever the points and with or without a red line.
 */
export type DecisionStanding = "clear" | "needs-decision" | "decided";

export function decisionStanding(
  current: number,
  redLine: number | null,
  lastDecisionPoints: number | null,
  openProposals = 0,
): DecisionStanding {
  if (openProposals > 0) {
    return "needs-decision";
  }

  if (!isBelowRedLine(current, redLine)) {
    return "clear";
  }

  return lastDecisionPoints === null || current < lastDecisionPoints
    ? "needs-decision"
    : "decided";
}

/** The values a red line may take; the database CHECK holds the same range. */
export const RED_LINE_MIN = 1;
export const RED_LINE_MAX = DISCIPLINE_STARTING_POINTS - 1;

/**
 * Lowest points first, so the students who need attention lead the list.
 * Ties fall back to name, so the order is stable between renders.
 */
export function byPointsAscending<
  T extends { points: StudentPoints; name: string },
>(a: T, b: T) {
  return a.points.current - b.points.current || a.name.localeCompare(b.name);
}

/**
 * Points taken from a whole class for a reason that is not one of the school's
 * violations, such as "Deliberation" (2026-11-12). Every record needs a
 * violation, so these share one the school gets the first time it is needed,
 * under this name, and the reason is written in each record's notes. It is
 * made retired, so it is never offered when recording an ordinary violation.
 */
export const CLASS_DEDUCTION_VIOLATION_NAME = "Class deduction";

/** What the form sends as its violation when a reason is written instead. */
export const OTHER_REASON_OPTION = "other-reason";

export type ClassDeductionSummary = {
  /** How many students still carry a record from it. */
  students: number;
  /** Each is null once the records no longer agree: some were edited since. */
  violationName: string | null;
  occurredAt: Date | null;
  points: number | null;
  /** The note they all carry, or null when they have none or differ. */
  notes: string | null;
};

/**
 * What a whole-class violation says now, read from the records it made
 * (2026-11-12). Nothing about it is stored apart from them, and each record
 * may be edited on its own afterwards, so a detail is given only while every
 * record still agrees on it.
 */
export function summariseClassDeduction(
  records: {
    violationName: string;
    occurredAt: Date;
    pointsDeducted: number;
    notes?: string | null;
  }[],
): ClassDeductionSummary {
  const first = records[0];
  const agree = (same: (record: (typeof records)[number]) => boolean) =>
    records.every(same);

  return {
    students: records.length,
    violationName:
      first && agree((record) => record.violationName === first.violationName)
        ? first.violationName
        : null,
    occurredAt:
      first && agree((record) => record.occurredAt.getTime() === first.occurredAt.getTime())
        ? first.occurredAt
        : null,
    points:
      first && agree((record) => record.pointsDeducted === first.pointsDeducted)
        ? first.pointsDeducted
        : null,
    notes:
      first?.notes && agree((record) => record.notes === first.notes) ? first.notes : null,
  };
}

/**
 * Names one violation on one date, so a "this was already recorded for the
 * class" warning is confirmed only for the pair it was shown for.
 */
export function classDeductionKey(violationId: string, occurredAt: string) {
  return `${violationId}|${occurredAt}`;
}

export { DISCIPLINE_STARTING_POINTS };
