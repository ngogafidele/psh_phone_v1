"use server";

import { getSchoolAccess } from "@/lib/authz";
import { searchStudents, type StudentSearchResult } from "@/lib/queries/students";
import { searchStudentsSchema } from "@/lib/schemas/students";

/**
 * The student lookup behind the school header's search box.
 *
 * It lives here rather than beside a route because no single route owns it: the
 * header is mounted by the school layout and so appears above both the
 * dashboard and every feature page, which sit in different route groups.
 *
 * A Server Action rather than a route handler, so a read goes through the same
 * `getSchoolAccess` gate as every mutation. Search is exactly the sort of
 * endpoint that quietly becomes an oracle — "does a student with this name
 * exist in that school?" is a disclosure even when no row is ever rendered — so
 * it re-resolves access and queries with the school the *server* returned, not
 * the id it was handed.
 */

export type StudentSearchOutcome =
  | { ok: true; students: StudentSearchResult[] }
  | { ok: false; error: string };

export async function searchStudentsAction(
  schoolId: string,
  query: string,
): Promise<StudentSearchOutcome> {
  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return { ok: false, error: "You do not have access to this school." };
  }

  const parsed = searchStudentsSchema.safeParse({ query });

  // Too short or too long is the normal state of a box being typed into, not a
  // failure worth surfacing — answer with nothing to show.
  if (!parsed.success) {
    return { ok: true, students: [] };
  }

  return {
    ok: true,
    students: await searchStudents(access.school.id, parsed.data.query),
  };
}
