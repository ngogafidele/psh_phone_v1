import "server-only";

import type { SchoolAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { SchoolRole, StaffAssignmentRole, StaffStatus } from "@/lib/generated/prisma/enums";
import type { MarksClass } from "@/lib/queries/marks";
import { findOwnStaffMember } from "@/lib/queries/staff";
import type { DecisionName, DeliberationName } from "@/lib/report-cards";
import { managesStudies, seesAllStaff } from "@/lib/staff";

/**
 * Report card notes (stage 2, 2026-11-04): who may type them, and reading
 * them back. Every query is filtered on the school the caller was authorised
 * for.
 */

export type NotesPermission = {
  /** The class teacher's remark for each term. */
  classTeacher: boolean;
  /** The head teacher's comment (each term and the year) and the decision. */
  headTeacher: boolean;
};

/**
 * Who writes what on a class's cards:
 *
 * - the head teacher's side (comments, the end-of-year decision): school
 *   administrators, System Monitors, the Head Teacher and the Director of
 *   Studies, while in post;
 * - the class teacher's remarks: all of those, and the class's own class
 *   teacher (an active class-teacher post on the class, for its year).
 *
 * Everyone else who can use Studies reads them.
 */
export async function reportNotesAccess(
  access: SchoolAccess,
  physicalClass: MarksClass,
): Promise<NotesPermission> {
  if (access.role !== SchoolRole.STAFF) {
    return { classTeacher: true, headTeacher: true };
  }

  const own = await findOwnStaffMember(access.school.id, access.user.id);
  if (!own) {
    return { classTeacher: false, headTeacher: false };
  }

  if (managesStudies(access.role, own) || seesAllStaff(access.role, own)) {
    return { classTeacher: true, headTeacher: true };
  }

  const inPost = own.status === StaffStatus.ACTIVE || own.status === StaffStatus.ON_LEAVE;
  const post = inPost
    ? await prisma.staffAssignment.findFirst({
        where: {
          schoolId: access.school.id,
          staffMemberId: own.id,
          classId: physicalClass.id,
          academicYearId: physicalClass.academicYearId,
          role: StaffAssignmentRole.CLASS_TEACHER,
          isActive: true,
        },
        select: { id: true },
      })
    : null;

  return { classTeacher: post !== null, headTeacher: false };
}

export type TermNote = { classTeacherRemark: string | null; headTeacherComment: string | null };
export type YearNote = {
  decision: DecisionName | null;
  deliberation: DeliberationName | null;
  headTeacherComment: string | null;
};

/** Each student's note for the class and term, by student id. */
export async function getTermNotes(schoolId: string, classId: string, termIds: string[]) {
  const rows = await prisma.termReportNote.findMany({
    where: { schoolId, classId, termId: { in: termIds } },
    select: { termId: true, studentId: true, classTeacherRemark: true, headTeacherComment: true },
  });

  // termId -> studentId -> note
  const byTerm = new Map<string, Map<string, TermNote>>();
  for (const row of rows) {
    const notes = byTerm.get(row.termId) ?? new Map<string, TermNote>();
    notes.set(row.studentId, {
      classTeacherRemark: row.classTeacherRemark,
      headTeacherComment: row.headTeacherComment,
    });
    byTerm.set(row.termId, notes);
  }
  return byTerm;
}

/** Each student's year note for the class, by student id. */
export async function getYearNotes(schoolId: string, classId: string) {
  const rows = await prisma.yearReportNote.findMany({
    where: { schoolId, classId },
    select: { studentId: true, decision: true, deliberation: true, headTeacherComment: true },
  });

  return new Map<string, YearNote>(
    rows.map((row) => [
      row.studentId,
      { decision: row.decision, deliberation: row.deliberation, headTeacherComment: row.headTeacherComment },
    ]),
  );
}
