import "server-only";

import { requireFeature, requireSchoolAccess, type SchoolAccess } from "@/lib/authz";
import type { FeatureKey } from "@/lib/features";
import type { Args } from "@/lib/mobile/registry";
import { Gender, StudentStatus } from "@/lib/generated/prisma/enums";

/**
 * What every page does first: the school (a 404 when the caller may not reach
 * it) and, for a feature's pages, the feature layout's `requireFeature`.
 * `requireSchoolAccess` throws Next's notFound/redirect, which the phone
 * wrapper answers as a 404.
 */
export async function pageAccess(schoolId: string, feature?: FeatureKey): Promise<SchoolAccess> {
  const access = await requireSchoolAccess(schoolId);

  return feature ? requireFeature(access, feature) : access;
}

/** The roster filters the website reads from its URL. */
export function rosterQuery(args: Args) {
  return {
    search: args.opt("q"),
    gender: args.pick("gender", Object.values(Gender)),
    status: args.pick("status", Object.values(StudentStatus)),
    sort: args.pick("sort", ["name", "studentNumber", "dateOfBirth"] as const),
    direction: args.pick("direction", ["asc", "desc"] as const),
    page: args.optInt("page") ?? 1,
  };
}
