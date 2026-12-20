// Relative imports, and the client passed in, so `prisma/verify-staff-edit.mts`
// runs the very writes `updateStaffMemberAction` makes under plain node.
import { TRANSACTION_OPTIONS } from "./constants.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { SchoolRole, SystemRole } from "./generated/prisma/enums.ts";
import { normaliseRwandanPhone } from "./messaging/provider.ts";
import { isUniqueViolation } from "./prisma-errors.ts";
import { toUtcDate, type UpdateStaffMemberInput } from "./schemas/staff.ts";
import { isInPost, mayChangeStaffLogin, staffEditEffects } from "./staff.ts";

export type StaffEditResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/**
 * Lessons a staff member is still timetabled for: those of a class whose
 * academic year has not ended. Lessons of finished years are the record of
 * what was taught, and are left as they are.
 */
export function upcomingLessonsWhere(schoolId: string, staffMemberId: string, now = new Date()) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  return { schoolId, staffMemberId, class: { academicYear: { endDate: { gte: today } } } };
}

class LastAdministratorError extends Error {}

function refused(field: string, message: string, error = message): StaffEditResult {
  return { ok: false, error, fieldErrors: { [field]: [message] } };
}

/**
 * Saves a staff member's details (2026-12-11), and what a change of status or
 * position means (`staffEditEffects`):
 *
 * - their login takes the new name, email and phone, when this school may
 *   change that login (`mayChangeStaffLogin`), as long as it can still sign
 *   in and still has somewhere to send its links;
 * - leaving ends their posts, the subjects they teach on a level and their
 *   lessons still to come, and their login's access here, revoking an unused
 *   account link as deleting them does;
 * - suspension ends the login's access only, and coming back in post gives it
 *   back (never the posts);
 * - a teaching position given up ends their teaching as leaving does.
 *
 * Nobody suspends themselves or marks themselves as having left, and the
 * school keeps an active administrator. Locked on the school row like a role
 * change, so membership changes in one school go one at a time. Every refusal
 * is decided before anything is written; the writes are one transaction.
 *
 * The caller has already checked the actor may edit staff here and parsed the
 * form; `actorRole` is their own role, a monitor's never the view they chose.
 */
export async function saveStaffDetails(
  db: PrismaClient,
  input: {
    schoolId: string;
    staffMemberId: string;
    actorId: string;
    actorRole: SchoolRole | "SYSTEM_MONITOR";
    data: UpdateStaffMemberInput;
    now?: Date;
  },
): Promise<StaffEditResult> {
  const { schoolId, staffMemberId, actorId, actorRole, data } = input;
  const now = input.now ?? new Date();

  return db
    .$transaction(async (tx): Promise<StaffEditResult> => {
      await tx.$queryRaw`SELECT id FROM "School" WHERE id = ${schoolId} FOR UPDATE`;

      const member = await tx.staffMember.findFirst({
        where: { id: staffMemberId, schoolId, deletedAt: null },
        select: {
          id: true,
          status: true,
          position: true,
          userId: true,
          user: {
            select: {
              id: true,
              email: true,
              username: true,
              mustChangePassword: true,
              systemRole: true,
              memberships: { select: { schoolId: true, role: true } },
            },
          },
        },
      });

      if (!member) {
        return { ok: false, error: "That staff member does not belong to this school." };
      }

      const effects = staffEditEffects(member, data);

      if (member.userId === actorId && !isInPost(data.status)) {
        const message = "You cannot suspend yourself or mark yourself as having left.";
        return refused("status", message, `${message} Ask another administrator.`);
      }

      // Their login, checked in full before anything is written.
      const account = member.user;
      const loginChanges = account !== null && mayChangeStaffLogin(actorRole, account, schoolId);
      const loginEmail = data.email ?? null;
      const loginPhone = data.phone ? normaliseRwandanPhone(data.phone) : null;

      if (account && loginChanges) {
        // An account that has set its password and has no username signs in
        // with its email; taking that away would lock its holder out.
        if (!loginEmail && account.email && !account.username && !account.mustChangePassword) {
          return refused("email", "Their login signs in with this email, so it cannot be removed.");
        }

        if (!loginEmail && !loginPhone) {
          return refused(
            "email",
            "Their login needs an email or a Rwandan mobile number to send its links to.",
          );
        }

        if (loginEmail && loginEmail !== account.email) {
          const other = await tx.user.findUnique({
            where: { email: loginEmail },
            select: { id: true },
          });

          if (other && other.id !== account.id) {
            return refused("email", "Another account already uses this email.");
          }
        }
      }

      await tx.staffMember.update({
        where: { id: member.id },
        data: {
          name: data.name,
          gender: data.gender,
          dateOfBirth: data.dateOfBirth ? toUtcDate(data.dateOfBirth) : null,
          email: data.email ?? null,
          phone: data.phone ?? null,
          position: data.position,
          positionOther: data.positionOther ?? null,
          employmentType: data.employmentType,
          status: data.status,
          department: data.department ?? null,
          qualification: data.qualification ?? null,
          hireDate: toUtcDate(data.hireDate),
          endDate: data.endDate ? toUtcDate(data.endDate) : null,
        },
      });

      if (account && loginChanges) {
        await tx.user.update({
          where: { id: account.id },
          data: { name: data.name, email: loginEmail, phone: loginPhone },
        });
      }

      if (effects.endsTeaching) {
        await tx.staffAssignment.updateMany({
          where: { schoolId, staffMemberId: member.id, isActive: true },
          data: { isActive: false, endedAt: now },
        });

        await tx.subjectTeacher.updateMany({
          where: { schoolId, staffMemberId: member.id, isActive: true },
          data: { isActive: false, endedAt: now },
        });

        // The lessons stay, with no teacher, for the timetable to re-plan.
        // updatedAt moves on, so a timetable opened earlier is refused as stale.
        await tx.timetableEntry.updateMany({
          where: upcomingLessonsWhere(schoolId, member.id, now),
          data: { staffMemberId: null, staffSchoolId: null, updatedById: actorId, updatedAt: now },
        });
      }

      if (member.userId && effects.endsAccess) {
        // This school only: an account in other schools keeps working there.
        await tx.schoolMembership.updateMany({
          where: { userId: member.userId, schoolId, isActive: true },
          data: { isActive: false },
        });

        const remaining = await tx.schoolMembership.count({
          where: {
            schoolId,
            role: SchoolRole.SCHOOL_ADMIN,
            isActive: true,
            user: { isActive: true },
          },
        });

        if (remaining === 0) {
          // Thrown to roll everything back; turned into a result below.
          throw new LastAdministratorError();
        }
      }

      if (member.userId && effects.revokesLinks) {
        // As deleting them: whoever holds an unused link could still set the
        // account's password, unless the account is needed at another school.
        const elsewhere = await tx.schoolMembership.count({
          where: { userId: member.userId, isActive: true, schoolId: { not: schoolId } },
        });

        if (elsewhere === 0) {
          await tx.accountLink.updateMany({
            where: { userId: member.userId, usedAt: null, revokedAt: null },
            data: { revokedAt: now, tokenEncrypted: null },
          });
        }
      }

      if (member.userId && effects.restoresAccess) {
        // As restoring a deleted staff member: not for a login since switched
        // off or made a System Monitor.
        await tx.schoolMembership.updateMany({
          where: {
            userId: member.userId,
            schoolId,
            user: { isActive: true, systemRole: SystemRole.USER },
          },
          data: { isActive: true },
        });
      }

      return { ok: true };
    }, TRANSACTION_OPTIONS)
    .catch((error: unknown): StaffEditResult => {
      if (error instanceof LastAdministratorError) {
        return refused(
          "status",
          "The school needs an active administrator.",
          "This is the school's only active administrator. Make someone else an administrator first.",
        );
      }

      if (isUniqueViolation(error, "User_email_key")) {
        return refused("email", "Another account already uses this email.");
      }

      throw error;
    });
}
