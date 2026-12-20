import "server-only";

import { GENDER_LABELS, STUDENT_STATUS_LABELS } from "@/lib/format";
import { Gender, StudentStatus } from "@/lib/generated/prisma/enums";
import type { ClassRosterQuery } from "@/lib/queries/students";

/**
 * The roster filters as a download route reads them from its query string.
 *
 * Every roster download — PDF or Excel, school-wide or one class — goes
 * through this, so "download" always means "download what I am looking at",
 * whichever format was chosen. Unknown values are dropped, not passed on.
 */

/** Narrows a raw search param to one of the allowed values, or undefined. */
function pick<T extends string>(
  value: string | null,
  allowed: readonly T[],
): T | undefined {
  return value && allowed.includes(value as T) ? (value as T) : undefined;
}

export function rosterQueryFromSearchParams(
  params: URLSearchParams,
): ClassRosterQuery {
  return {
    search: params.get("q")?.trim() || undefined,
    gender: pick(params.get("gender"), Object.values(Gender)),
    status: pick(params.get("status"), Object.values(StudentStatus)),
    sort: pick(params.get("sort"), [
      "name",
      "studentNumber",
      "dateOfBirth",
    ] as const),
    direction: pick(params.get("direction"), ["asc", "desc"] as const),
  };
}

/** Human-readable description of the filters, or null when none apply. */
export function rosterFilterSummary(query: ClassRosterQuery): string | null {
  return (
    [
      query.search ? `“${query.search}”` : null,
      query.gender ? GENDER_LABELS[query.gender] : null,
      query.status ? STUDENT_STATUS_LABELS[query.status] : null,
    ]
      .filter(Boolean)
      .join(", ") || null
  );
}
