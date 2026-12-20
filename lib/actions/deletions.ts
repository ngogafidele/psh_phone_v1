"use server";

import { revalidatePath } from "next/cache";

import { getFeatureAccess, getSchoolAccess } from "@/lib/authz";
import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { SchoolRole, SystemRole } from "@/lib/generated/prisma/enums";
import { canManageDiscipline } from "@/lib/queries/staff";

/**
 * Soft deletion and restoring, for System Monitors only (2026-10-22) — except
 * deleting a discipline record, which school administrators may do too
 * (2026-11-11, asked for by the user), and Discipline managers (2026-12-16).
 * Restoring stays with monitors.
 *
 * Nothing here removes a row. Deleting stamps `deletedAt`/`deletedById`, and
 * every read leaves the row out from then on; restoring clears both. Deleting a
 * student also ends their current enrolment, and deleting a staff member ends
 * their teaching posts, their login's membership in this school and, when the
 * login has no other school, its unused account link — the decisions taken
 * with the user. Restoring brings the record back, not those.
 *
 * Bound to their target on the server page, so no id the client could change
 * is trusted beyond being a coordinate: each write is scoped to the school
 * `getSchoolAccess` resolved, and each is conditional on the current state, so
 * two monitors pressing at once cannot both act.
 */

export type DeletionResult = { ok: true } | { ok: false; error: string };

const NOT_FOUND: DeletionResult = {
  ok: false,
  error: "That was not found. It may already have been deleted or restored.",
};

/** The school, when the caller is a System Monitor allowed into it. */
async function monitorAccess(schoolId: string) {
  const access = await getSchoolAccess(schoolId);

  return access?.role === "SYSTEM_MONITOR" ? access : null;
}

/**
 * The school, when the caller may delete a discipline record: a school
 * administrator with Discipline on, or a System Monitor (2026-11-11), or a
 * Discipline manager (2026-12-16). Other staff may not, not even a record
 * they made.
 */
async function recordDeleterAccess(schoolId: string) {
  const access = await getFeatureAccess(schoolId, "discipline");

  return access && (await canManageDiscipline(access)) ? access : null;
}

function refresh(schoolId: string) {
  // Counts, rosters and the dashboard all change; the whole school subtree.
  revalidatePath(`/schools/${schoolId}`, "layout");
}

class LastAdministratorError extends Error {}

export async function deleteStudentAction(
  schoolId: string,
  studentId: string,
): Promise<DeletionResult> {
  const access = await monitorAccess(schoolId);

  if (!access) {
    return NOT_FOUND;
  }

  const { school, user } = access;
  const now = new Date();

  const deleted = await prisma.$transaction(async (tx) => {
    const { count } = await tx.student.updateMany({
      where: { id: studentId, schoolId: school.id, deletedAt: null },
      data: { deletedAt: now, deletedById: user.id },
    });

    if (count === 0) {
      return false;
    }

    // Ended, not deleted, as dropping from a class does: the class stays part
    // of their record, and a restored student comes back with no class.
    await tx.studentClassEnrollment.updateMany({
      where: { schoolId: school.id, studentId, isActive: true },
      data: { isActive: false, endedAt: now },
    });

    return true;
  }, TRANSACTION_OPTIONS);

  if (!deleted) {
    return NOT_FOUND;
  }

  refresh(school.id);
  return { ok: true };
}

export async function restoreStudentAction(
  schoolId: string,
  studentId: string,
): Promise<DeletionResult> {
  const access = await monitorAccess(schoolId);

  if (!access) {
    return NOT_FOUND;
  }

  const { count } = await prisma.student.updateMany({
    where: { id: studentId, schoolId: access.school.id, deletedAt: { not: null } },
    data: { deletedAt: null, deletedById: null },
  });

  if (count === 0) {
    return NOT_FOUND;
  }

  refresh(access.school.id);
  return { ok: true };
}

export async function deleteStaffMemberAction(
  schoolId: string,
  staffMemberId: string,
): Promise<DeletionResult> {
  const access = await monitorAccess(schoolId);

  if (!access) {
    return NOT_FOUND;
  }

  const { school, user } = access;
  const now = new Date();

  const outcome = await prisma
    .$transaction(async (tx) => {
      // The same lock as a role change: membership changes in one school go
      // one at a time, so the last-administrator check below holds.
      await tx.$queryRaw`SELECT id FROM "School" WHERE id = ${school.id} FOR UPDATE`;

      const member = await tx.staffMember.findFirst({
        where: { id: staffMemberId, schoolId: school.id, deletedAt: null },
        select: { id: true, userId: true },
      });

      if (!member) {
        return NOT_FOUND;
      }

      await tx.staffMember.update({
        where: { id: member.id },
        data: { deletedAt: now, deletedById: user.id },
      });

      await tx.staffAssignment.updateMany({
        where: { schoolId: school.id, staffMemberId: member.id, isActive: true },
        data: { isActive: false, endedAt: now },
      });

      // And the subjects they teach on a level, ended the same way.
      await tx.subjectTeacher.updateMany({
        where: { schoolId: school.id, staffMemberId: member.id, isActive: true },
        data: { isActive: false, endedAt: now },
      });

      if (member.userId) {
        // This school only: an account in other schools keeps working there.
        await tx.schoolMembership.updateMany({
          where: { userId: member.userId, schoolId: school.id, isActive: true },
          data: { isActive: false },
        });

        const remaining = await tx.schoolMembership.count({
          where: {
            schoolId: school.id,
            role: SchoolRole.SCHOOL_ADMIN,
            isActive: true,
            user: { isActive: true },
          },
        });

        if (remaining === 0) {
          // Thrown to roll everything back; turned into a result below.
          throw new LastAdministratorError();
        }

        // Their unused account link goes too (2026-10-22): whoever holds it
        // could still set the account's password. Revoked, as deleting it
        // from System links does — it stops working and its copy is erased —
        // unless the account still has another school, where it is needed.
        const elsewhere = await tx.schoolMembership.count({
          where: { userId: member.userId, isActive: true, schoolId: { not: school.id } },
        });

        if (elsewhere === 0) {
          await tx.accountLink.updateMany({
            where: { userId: member.userId, usedAt: null, revokedAt: null },
            data: { revokedAt: now, tokenEncrypted: null },
          });
        }
      }

      return { ok: true } as const;
    }, TRANSACTION_OPTIONS)
    .catch((error: unknown): DeletionResult => {
      if (error instanceof LastAdministratorError) {
        return {
          ok: false,
          error:
            "This is the school's only active administrator. Make someone else an administrator first.",
        };
      }

      throw error;
    });

  if (outcome.ok) {
    refresh(school.id);
  }

  return outcome;
}

/**
 * Brings the staff record back, and its login's membership in this school
 * with it, since the deletion is what ended it. Teaching posts stay ended. A
 * login since made a System Monitor, or switched off, is not given access.
 */
export async function restoreStaffMemberAction(
  schoolId: string,
  staffMemberId: string,
): Promise<DeletionResult> {
  const access = await monitorAccess(schoolId);

  if (!access) {
    return NOT_FOUND;
  }

  const { school } = access;

  const restored = await prisma.$transaction(async (tx) => {
    const member = await tx.staffMember.findFirst({
      where: { id: staffMemberId, schoolId: school.id, deletedAt: { not: null } },
      select: { id: true, userId: true },
    });

    if (!member) {
      return false;
    }

    await tx.staffMember.update({
      where: { id: member.id },
      data: { deletedAt: null, deletedById: null },
    });

    if (member.userId) {
      await tx.schoolMembership.updateMany({
        where: {
          userId: member.userId,
          schoolId: school.id,
          user: { isActive: true, systemRole: SystemRole.USER },
        },
        data: { isActive: true },
      });
    }

    return true;
  }, TRANSACTION_OPTIONS);

  if (!restored) {
    return NOT_FOUND;
  }

  refresh(school.id);
  return { ok: true };
}

export async function deleteDisciplineRecordAction(
  schoolId: string,
  recordId: string,
): Promise<DeletionResult> {
  const access = await recordDeleterAccess(schoolId);

  if (!access) {
    return NOT_FOUND;
  }

  // Its points come back at once: every score is derived from the records
  // that are not deleted (COUNTED_RECORDS, lib/queries/discipline.ts).
  const { count } = await prisma.disciplineRecord.updateMany({
    where: { id: recordId, schoolId: access.school.id, deletedAt: null },
    data: { deletedAt: new Date(), deletedById: access.user.id },
  });

  if (count === 0) {
    return NOT_FOUND;
  }

  refresh(access.school.id);
  return { ok: true };
}

/**
 * Undoes a violation recorded for a whole class (2026-11-12): every record it
 * made that is not deleted yet is deleted, as `deleteDisciplineRecordAction`
 * does one — so the points come back at once, and a System Monitor can restore
 * any of them from Deleted. Records already deleted one by one are left as
 * they were. The same people as deleting one record.
 */
export async function undoClassDeductionAction(
  schoolId: string,
  classDeductionId: string,
): Promise<DeletionResult> {
  const access = await recordDeleterAccess(schoolId);

  if (!access) {
    return NOT_FOUND;
  }

  const { count } = await prisma.disciplineRecord.updateMany({
    where: { classDeductionId, schoolId: access.school.id, deletedAt: null },
    data: { deletedAt: new Date(), deletedById: access.user.id },
  });

  if (count === 0) {
    return NOT_FOUND;
  }

  refresh(access.school.id);
  return { ok: true };
}

export async function restoreDisciplineRecordAction(
  schoolId: string,
  recordId: string,
): Promise<DeletionResult> {
  const access = await monitorAccess(schoolId);

  if (!access) {
    return NOT_FOUND;
  }

  const { count } = await prisma.disciplineRecord.updateMany({
    where: { id: recordId, schoolId: access.school.id, deletedAt: { not: null } },
    data: { deletedAt: null, deletedById: null },
  });

  if (count === 0) {
    return NOT_FOUND;
  }

  refresh(access.school.id);
  return { ok: true };
}
