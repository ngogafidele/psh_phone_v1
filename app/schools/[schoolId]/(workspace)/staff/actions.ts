"use server";

import { revalidatePath } from "next/cache";

import { getFeatureAccess, type SchoolAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  AccountLinkPurpose,
  LeaveStatus,
  SchoolRole,
  StaffAssignmentRole,
  StaffAttendanceStatus,
  StaffStatus,
  SystemRole,
} from "@/lib/generated/prisma/enums";
import {
  issueResetLink,
  type ResetPasswordResult,
} from "@/lib/password-reset";
import { issueAccountLinkIn, type IssuedAccountLink } from "@/lib/account-links";
import { deliverAccountLink, type LinkDelivery } from "@/lib/account-link-delivery";
import { normaliseRwandanPhone } from "@/lib/messaging/provider";
import { unusablePasswordHash } from "@/lib/passwords";
import { getAcademicContext } from "@/lib/queries/academic";
import { getStaffVisibility, nextStaffNumber } from "@/lib/queries/staff";
import {
  changeStaffRoleSchema,
  createAssignmentSchema,
  createLeaveRequestSchema,
  createStaffMemberSchema,
  decideLeaveRequestSchema,
  endAssignmentSchema,
  recordAttendanceSchema,
  toUtcDate,
  updateStaffMemberSchema,
} from "@/lib/schemas/staff";
import { setDisciplineManager } from "@/lib/discipline-manager";
import { canResetStaffLogin } from "@/lib/staff";
import { saveStaffDetails } from "@/lib/staff-edit";
import { setStudiesManager } from "@/lib/studies-manager";
import { wordingFor } from "@/lib/wording";

/**
 * Mutations for the Staff feature.
 *
 * Every action runs the same opening sequence, deliberately:
 *
 *   1. resolve the caller's access to this school (never trust the schoolId)
 *   2. confirm the caller may perform this kind of change
 *   3. re-validate the payload on the server
 *   4. confirm every referenced record belongs to that same school
 *   5. only then write
 *
 * A Server Action is a public HTTP endpoint. The schoolId, staffMemberId,
 * classId and subjectId it receives are requests, not permissions.
 */

export type ActionResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const GENERIC_DENIAL = "You do not have access to this school.";
const ADMIN_ONLY =
  "Only a school administrator can change teaching assignments.";

function isUniqueViolation(error: unknown, index?: string) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }

  if (error.code !== "P2002") {
    return false;
  }

  if (!index) {
    return true;
  }

  const meta = error.meta as
    | {
        target?: unknown;
        driverAdapterError?: { cause?: { constraint?: { index?: unknown } } };
      }
    | undefined;
  // Under the pg driver adapter, `target` is absent and the violated index is
  // reported here instead, e.g. "StaffMember_schoolId_staffNumber_key".
  const target =
    meta?.target ?? meta?.driverAdapterError?.cause?.constraint?.index;

  return typeof target === "string"
    ? target.includes(index)
    : Array.isArray(target)
      ? target.some((entry) => String(entry).includes(index))
      : true;
}

/**
 * Ordinary staff act only on their own record, as they see only their own
 * profile; administrators and the head teacher act on anyone's. A record the
 * caller may not see gets the same answer as one from another school.
 */
async function maySeeStaffMember(access: SchoolAccess, staffMemberId: string) {
  const visibility = await getStaffVisibility(access);

  return visibility.all || visibility.ownId === staffMemberId;
}

// ---------------------------------------------------------------------------
// Adding a staff member
// ---------------------------------------------------------------------------

export type CreateStaffMemberResult =
  | {
      ok: true;
      staffMemberId: string;
      staffNumber: string;
      name: string;
      /** Null when no login was asked for. */
      login: {
        /** Where its link goes: the email, or the phone when there is none. */
        contact: string;
        /**
         * The new login's setup link, to pass on. Null when an existing account
         * was added instead — its password is not touched.
         */
        setupLink: IssuedAccountLink | null;
        /** How the setup link went out; null when no link was issued. */
        delivery: LinkDelivery | null;
        reusedExistingAccount: boolean;
      } | null;
    }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const ALREADY_IN_SCHOOL =
  "That email address already has an account at this school.";

/**
 * Adds a staff member to this school, and optionally gives them a login.
 *
 * Administrators only. The profile, the account and the STAFF membership are
 * written in one transaction: a login with no profile, or a profile claiming an
 * account that has no access, would each be worse than the whole thing failing.
 *
 * The membership role is fixed at STAFF here, never read from the form, so
 * this path cannot mint another administrator. An email that already has an
 * account is added to this school as it is — the same rule as creating a
 * school — unless it is deactivated, a System Monitor, or already here.
 */
export async function createStaffMemberAction(
  schoolId: string,
  formData: FormData,
): Promise<CreateStaffMemberResult> {
  const access = await getFeatureAccess(schoolId, "staff");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return {
      ok: false,
      error: "Only a school administrator can add staff.",
    };
  }

  const parsed = createStaffMemberSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<
        string,
        string[]
      >,
    };
  }

  const { school } = access;
  const data = parsed.data;
  const { name } = data;
  // Where a new login's link goes: the email, the phone when it is a Rwandan
  // mobile, or both. The schema has made sure there is at least one. Only an
  // email finds an existing account: phones are not unique.
  const loginEmail = data.createLogin ? (data.email ?? null) : null;
  const loginPhone =
    data.createLogin && data.phone ? normaliseRwandanPhone(data.phone) : null;

  let existingUserId: string | null = null;
  let setupLink: IssuedAccountLink | null = null;
  let passwordHash: string | null = null;

  if (loginEmail) {
    const existing = await prisma.user.findUnique({
      where: { email: loginEmail },
      select: {
        id: true,
        isActive: true,
        systemRole: true,
        memberships: { where: { schoolId: school.id }, select: { id: true } },
      },
    });

    if (existing && !existing.isActive) {
      return {
        ok: false,
        error:
          "That account is deactivated. Use a different email address, or ask a System Monitor to reactivate it.",
        fieldErrors: { email: ["This account is deactivated."] },
      };
    }

    if (existing?.systemRole === SystemRole.SYSTEM_MONITOR) {
      return {
        ok: false,
        error: "That email address belongs to a system account and cannot be added as staff.",
        fieldErrors: { email: ["Use a different email address."] },
      };
    }

    // Covers an inactive membership too: reactivating someone, or quietly
    // turning an administrator into staff, is not a side effect of this form.
    if (existing && existing.memberships.length > 0) {
      return {
        ok: false,
        error: ALREADY_IN_SCHOOL,
        fieldErrors: { email: ["Already has an account here."] },
      };
    }

    existingUserId = existing?.id ?? null;
  }

  if (data.createLogin && !existingUserId) {
    // bcrypt is ~100ms of CPU; done before the transaction so it does not
    // hold a database connection open.
    passwordHash = await unusablePasswordHash();
  }

  // Same race as student numbers: `nextStaffNumber` suggests, the unique index
  // decides, and the loser asks again.
  let created: { id: string; staffNumber: string } | null = null;

  for (let attempt = 0; attempt < 5 && !created; attempt++) {
    const staffNumber = await nextStaffNumber(school.id);

    try {
      created = await prisma.$transaction(async (tx) => {
        let userId: string | null = null;

        if (data.createLogin) {
          userId =
            existingUserId ??
            (
              await tx.user.create({
                data: {
                  name,
                  email: loginEmail,
                  phone: loginPhone,
                  passwordHash: passwordHash!,
                  // Cleared when they choose a password through the link.
                  mustChangePassword: true,
                },
                select: { id: true },
              })
            ).id;

          if (!existingUserId) {
            setupLink = await issueAccountLinkIn(tx, {
              userId,
              purpose: AccountLinkPurpose.SETUP,
              issuedById: access.user.id,
            });
          }

          await tx.schoolMembership.create({
            data: {
              userId,
              schoolId: school.id,
              role: SchoolRole.STAFF,
              isActive: true,
            },
          });
        }

        return tx.staffMember.create({
          data: {
            schoolId: school.id,
            staffNumber,
            name: data.name,
            gender: data.gender,
            dateOfBirth: data.dateOfBirth ? toUtcDate(data.dateOfBirth) : null,
            email: data.email ?? null,
            phone: data.phone ?? null,
            position: data.position,
            positionOther: data.positionOther ?? null,
            employmentType: data.employmentType,
            status: StaffStatus.ACTIVE,
            department: data.department ?? null,
            qualification: data.qualification ?? null,
            hireDate: toUtcDate(data.hireDate),
            userId,
          },
          select: { id: true, staffNumber: true },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error, "staffNumber")) {
        // Someone else took this number in the meantime; loop and take the next.
        continue;
      }

      if (isUniqueViolation(error, "email")) {
        return {
          ok: false,
          error: "That email address was claimed while this form was open. Try again.",
          fieldErrors: { email: ["This email is already in use."] },
        };
      }

      if (isUniqueViolation(error, "userId")) {
        return {
          ok: false,
          error: ALREADY_IN_SCHOOL,
          fieldErrors: { email: ["Already has an account here."] },
        };
      }

      throw error;
    }
  }

  if (!created) {
    return {
      ok: false,
      error:
        "Could not assign a staff ID just now — too many staff were being added at once. Try again.",
    };
  }

  revalidatePath(`/schools/${school.id}/staff`);

  // After the commit: a link that fails to go out never undoes the staff
  // member. An SMS is paid from this school's wallet.
  const delivery = setupLink
    ? await deliverAccountLink(setupLink, access.user.id, school.id)
    : null;

  return {
    ok: true,
    staffMemberId: created.id,
    staffNumber: created.staffNumber,
    name,
    login: data.createLogin
      ? {
          contact: (loginEmail ?? loginPhone)!,
          setupLink,
          delivery,
          reusedExistingAccount: existingUserId !== null,
        }
      : null,
  };
}

/**
 * Resets a staff member's login and issues a RESET link for its holder.
 *
 * Administrators only, and only for an account this school wholly owns: a
 * STAFF membership here and no membership anywhere else. An account shared
 * with another school is left to a System Monitor — otherwise one school's
 * administrator could take over a login that opens another school.
 *
 * The account is reached through the staff record, looked up in this school,
 * so no user id is ever taken from the client.
 */
export async function resetStaffPasswordAction(
  schoolId: string,
  staffMemberId: string,
): Promise<ResetPasswordResult> {
  const access = await getFeatureAccess(schoolId, "staff");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return {
      ok: false,
      error: "Only a school administrator can reset a password.",
    };
  }

  const { school, user } = access;

  const member = await prisma.staffMember.findFirst({
    where: { id: staffMemberId, schoolId: school.id, deletedAt: null },
    select: {
      id: true,
      user: {
        select: {
          id: true,
          systemRole: true,
          memberships: { select: { schoolId: true, role: true } },
        },
      },
    },
  });

  if (!member) {
    return { ok: false, error: "That staff member does not belong to this school." };
  }

  const account = member.user;

  if (!account) {
    return { ok: false, error: "This staff member has no login to reset." };
  }

  if (account.id === user.id) {
    return {
      ok: false,
      error: "Change your own password from your account menu instead.",
    };
  }

  // A System Monitor oversees every school, so an account shared between them
  // is theirs to reset; only another monitor's account is out of reach.
  const allowed =
    access.role === "SYSTEM_MONITOR"
      ? account.systemRole === SystemRole.USER
      : canResetStaffLogin(account, school.id);

  if (!allowed) {
    return {
      ok: false,
      error:
        "This login is also used at another school or as an administrator, so only a System Monitor can reset it.",
    };
  }

  const result = await issueResetLink(account.id, user.id, school.id);

  revalidatePath(`/schools/${school.id}/staff/${member.id}`);

  return result;
}

export type ChangeStaffRoleResult =
  | { ok: true; role: SchoolRole }
  | { ok: false; error: string };

/**
 * Makes a staff member's login a school administrator, or back into staff, in
 * this school only — a role is per membership, so their standing at any other
 * school is untouched.
 *
 * Administrators only. Nobody changes their own role, and the school is never
 * left without an active administrator. Concurrent changes in one school are
 * serialised on the school row: without that, two administrators demoting each
 * other at the same moment would each see the other still in post, and both
 * would succeed.
 *
 * Bound to the school and staff record on the server page; only the new role
 * comes from the client, and it is validated here.
 */
export async function changeStaffRoleAction(
  schoolId: string,
  staffMemberId: string,
  role: string,
): Promise<ChangeStaffRoleResult> {
  const access = await getFeatureAccess(schoolId, "staff");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return { ok: false, error: "Only a school administrator can change roles." };
  }

  const parsed = changeStaffRoleSchema.safeParse({ role });

  if (!parsed.success) {
    return { ok: false, error: "Choose Staff or School Administrator." };
  }

  const { school, user } = access;
  const newRole = parsed.data.role;

  const member = await prisma.staffMember.findFirst({
    where: { id: staffMemberId, schoolId: school.id, deletedAt: null },
    select: { id: true, userId: true },
  });

  if (!member) {
    return { ok: false, error: "That staff member does not belong to this school." };
  }

  if (!member.userId) {
    return {
      ok: false,
      error: "This staff member has no login, so there is no role to change.",
    };
  }

  if (member.userId === user.id) {
    return {
      ok: false,
      error: "You cannot change your own role. Ask another administrator.",
    };
  }

  const userId = member.userId;

  const outcome = await prisma.$transaction(async (tx) => {
    // One role change per school at a time; see the note above.
    await tx.$queryRaw`SELECT id FROM "School" WHERE id = ${school.id} FOR UPDATE`;

    const membership = await tx.schoolMembership.findUnique({
      where: { userId_schoolId: { userId, schoolId: school.id } },
      select: { id: true, role: true, isActive: true },
    });

    if (!membership || !membership.isActive) {
      return { ok: false as const, error: "This login no longer has access to this school." };
    }

    if (membership.role === newRole) {
      return { ok: true as const };
    }

    await tx.schoolMembership.update({
      where: { id: membership.id },
      data: { role: newRole },
    });

    if (newRole === SchoolRole.STAFF) {
      const remaining = await tx.schoolMembership.count({
        where: {
          schoolId: school.id,
          role: SchoolRole.SCHOOL_ADMIN,
          isActive: true,
          user: { isActive: true },
        },
      });

      if (remaining === 0) {
        // Thrown to roll the update back; turned into a result below.
        throw new LastAdministratorError();
      }
    }

    return { ok: true as const };
  }).catch((error: unknown) => {
    if (error instanceof LastAdministratorError) {
      return {
        ok: false as const,
        error: "This is the school's only active administrator. Make someone else an administrator first.",
      };
    }

    throw error;
  });

  if (!outcome.ok) {
    return outcome;
  }

  revalidatePath(`/schools/${school.id}/staff/${member.id}`);

  return { ok: true, role: newRole };
}

class LastAdministratorError extends Error {}

// ---------------------------------------------------------------------------
// Editing a staff member's details
// ---------------------------------------------------------------------------

/**
 * Saves a staff member's details (2026-12-11). Administrators and System
 * Monitors only; what the save does beyond the fields, and every refusal, is
 * `saveStaffDetails` (lib/staff-edit.ts). Nothing is recorded about who
 * edited (decided 2026-12-11).
 */
export async function updateStaffMemberAction(
  schoolId: string,
  staffMemberId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "staff");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return {
      ok: false,
      error: "Only a school administrator can edit a staff member's details.",
    };
  }

  const parsed = updateStaffMemberSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const { school, user } = access;
  const outcome = await saveStaffDetails(prisma, {
    schoolId: school.id,
    staffMemberId,
    actorId: user.id,
    actorRole: access.role,
    data: parsed.data,
  });

  if (outcome.ok) {
    revalidatePath(`/schools/${school.id}/staff`, "layout");
    revalidatePath(`/schools/${school.id}/timetable`, "layout");
    revalidatePath(`/schools/${school.id}/studies`, "layout");
  }

  return outcome;
}

// ---------------------------------------------------------------------------
// Making a staff member a Studies manager
// ---------------------------------------------------------------------------

/**
 * Gives a staff member full Studies management, or takes it back
 * (2026-12-16): subjects, every subject's marks, remarks, report cards, every
 * Studies download and the timetables, as the DOS has. Administrators and
 * System Monitors only; the write and its refusals are `setStudiesManager`
 * (lib/studies-manager.ts). Bound to the school and staff record on the
 * server page; only on or off comes from the client.
 */
export async function setStudiesManagerAction(
  schoolId: string,
  staffMemberId: string,
  on: boolean,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "staff");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return {
      ok: false,
      error: "Only a school administrator can choose who manages Studies.",
    };
  }

  if (typeof on !== "boolean") {
    return { ok: false, error: "Choose whether they manage Studies." };
  }

  const { school, user } = access;
  const outcome = await setStudiesManager(prisma, {
    schoolId: school.id,
    staffMemberId,
    actorId: user.id,
    on,
  });

  if (outcome.ok) {
    revalidatePath(`/schools/${school.id}/staff`, "layout");
    revalidatePath(`/schools/${school.id}/timetable`, "layout");
    revalidatePath(`/schools/${school.id}/studies`, "layout");
  }

  return outcome;
}

// ---------------------------------------------------------------------------
// Making a staff member a Discipline manager
// ---------------------------------------------------------------------------

/**
 * Gives a staff member full Discipline management, or takes it back
 * (2026-12-16): what an administrator has in Discipline, but not the current
 * term (`managesDiscipline`, lib/staff.ts). Administrators and System
 * Monitors only; the write is `setDisciplineManager`
 * (lib/discipline-manager.ts). Bound to the school and staff record on the
 * server page; only on or off comes from the client.
 */
export async function setDisciplineManagerAction(
  schoolId: string,
  staffMemberId: string,
  on: boolean,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "staff");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return {
      ok: false,
      error: "Only a school administrator can choose who manages Discipline.",
    };
  }

  if (typeof on !== "boolean") {
    return { ok: false, error: "Choose whether they manage Discipline." };
  }

  const { school, user } = access;
  const outcome = await setDisciplineManager(prisma, {
    schoolId: school.id,
    staffMemberId,
    actorId: user.id,
    on,
  });

  if (outcome.ok) {
    revalidatePath(`/schools/${school.id}/staff`, "layout");
    revalidatePath(`/schools/${school.id}/discipline`, "layout");
  }

  return outcome;
}

export async function createAssignmentAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "staff");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  // Timetabling is administrative. Staff can record day-to-day data in later
  // sub-stages, but not reassign who teaches what.
  if (access.role === SchoolRole.STAFF) {
    return { ok: false, error: ADMIN_ONLY };
  }

  const parsed = createAssignmentSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<
        string,
        string[]
      >,
    };
  }

  const { school } = access;
  const w = wordingFor(school);
  const { staffMemberId, classId, subjectId, role } = parsed.data;

  const { academicYear } = await getAcademicContext(school.id);

  if (!academicYear) {
    return {
      ok: false,
      error:
        "This school has no academic year set up, so assignments cannot be made yet.",
    };
  }

  // Each referenced record is looked up scoped to this school, so an id
  // belonging to another school simply is not found.
  const [member, physicalClass, subject] = await Promise.all([
    prisma.staffMember.findFirst({
      where: { id: staffMemberId, schoolId: school.id, deletedAt: null },
      select: { id: true },
    }),
    prisma.physicalClass.findFirst({
      where: { id: classId, schoolId: school.id, academicYearId: academicYear.id },
      select: { id: true },
    }),
    subjectId
      ? prisma.subject.findFirst({
          where: { id: subjectId, schoolId: school.id },
          select: { id: true },
        })
      : Promise.resolve(null),
  ]);

  if (!member) {
    return {
      ok: false,
      error: "That staff member does not belong to this school.",
    };
  }

  if (!physicalClass) {
    return {
      ok: false,
      error: `That ${w.class} does not belong to this school's current academic year.`,
      fieldErrors: { classId: [`Choose ${w.aClass} from this school.`] },
    };
  }

  if (subjectId && !subject) {
    return {
      ok: false,
      error: `That ${w.subject} does not belong to this school.`,
      fieldErrors: { subjectId: [`Choose ${w.aSubject} from this school.`] },
    };
  }

  // A class-teacher post never carries a subject, whatever was submitted.
  const effectiveSubjectId =
    role === StaffAssignmentRole.CLASS_TEACHER ? null : (subject?.id ?? null);

  try {
    await prisma.staffAssignment.create({
      data: {
        schoolId: school.id,
        staffMemberId: member.id,
        classId: physicalClass.id,
        academicYearId: academicYear.id,
        subjectId: effectiveSubjectId,
        // Derived from the verified school, never accepted from the client.
        // A CHECK constraint rejects any row where this drifts from schoolId.
        subjectSchoolId: effectiveSubjectId ? school.id : null,
        role,
        isActive: true,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error, "one_active_class_teacher")) {
      return {
        ok: false,
        error:
          `This ${w.class} already has an active ${w.classTeacher}. End that post first.`,
        fieldErrors: { role: [`This ${w.class} already has a ${w.classTeacher}.`] },
      };
    }

    if (isUniqueViolation(error)) {
      return {
        ok: false,
        error: `This person already holds that exact post for this ${w.class}.`,
      };
    }

    throw error;
  }

  revalidatePath(`/schools/${school.id}/staff/${member.id}`);
  revalidatePath(`/schools/${school.id}/staff`);

  return { ok: true };
}

/**
 * Ends an assignment rather than deleting it: the record of who taught what
 * survives, and ending a class-teacher post frees the slot for a replacement.
 */
export async function endAssignmentAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "staff");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return { ok: false, error: ADMIN_ONLY };
  }

  const parsed = endAssignmentSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return { ok: false, error: "That assignment could not be identified." };
  }

  const { school } = access;

  const assignment = await prisma.staffAssignment.findFirst({
    where: { id: parsed.data.assignmentId, schoolId: school.id },
    select: { id: true, staffMemberId: true, isActive: true },
  });

  if (!assignment) {
    return {
      ok: false,
      error: "That assignment does not belong to this school.",
    };
  }

  if (!assignment.isActive) {
    return { ok: false, error: "That assignment has already ended." };
  }

  await prisma.staffAssignment.update({
    where: { id: assignment.id },
    data: { isActive: false, endedAt: new Date() },
  });

  revalidatePath(`/schools/${school.id}/staff/${assignment.staffMemberId}`);
  revalidatePath(`/schools/${school.id}/staff`);

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Attendance and leave
// ---------------------------------------------------------------------------

/**
 * Records one day for one staff member.
 *
 * Follows the same ordering the spec sets out for discipline:
 *
 *   authenticate -> authorise in this school -> verify the staff member belongs
 *   to this school -> derive the term from this school's calendar -> write ->
 *   attribute it to the authenticated user
 *
 * The term is resolved server-side from the date, never submitted: a
 * client-supplied term could belong to another school, or simply not contain
 * the date being recorded. `recordedById` comes from the session for the same
 * reason.
 *
 * Re-recording a day updates it, because the schema allows one record per
 * person per day — correcting a mistake should not leave two conflicting rows.
 */
export async function recordAttendanceAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "staff");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  const parsed = recordAttendanceSchema.safeParse(
    Object.fromEntries(formData),
  );

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<
        string,
        string[]
      >,
    };
  }

  const { school, user } = access;
  const { staffMemberId, date, status, minutesLate, notes } = parsed.data;

  const member = await prisma.staffMember.findFirst({
    where: { id: staffMemberId, schoolId: school.id, deletedAt: null },
    select: { id: true },
  });

  if (!member || !(await maySeeStaffMember(access, member.id))) {
    return {
      ok: false,
      error: "That staff member does not belong to this school.",
    };
  }

  const on = toUtcDate(date);

  if (on.getTime() > Date.now()) {
    return {
      ok: false,
      error: "Attendance cannot be recorded for a future date.",
      fieldErrors: { date: ["Choose today or an earlier date."] },
    };
  }

  // The term must be this school's, and must actually contain the date.
  const term = await prisma.term.findFirst({
    where: {
      schoolId: school.id,
      startDate: { lte: on },
      endDate: { gte: on },
    },
    select: { id: true },
  });

  if (!term) {
    return {
      ok: false,
      error: "No term in this school's calendar covers that date.",
      fieldErrors: { date: ["Choose a date inside a term."] },
    };
  }

  const payload = {
    status,
    minutesLate: status === StaffAttendanceStatus.LATE ? minutesLate! : null,
    notes: notes ?? null,
    termId: term.id,
    // From the session, never the form.
    recordedById: user.id,
  };

  await prisma.staffAttendanceRecord.upsert({
    where: { staffMemberId_date: { staffMemberId: member.id, date: on } },
    create: {
      schoolId: school.id,
      staffMemberId: member.id,
      date: on,
      ...payload,
    },
    update: payload,
  });

  revalidatePath(`/schools/${school.id}/staff/${member.id}`);

  return { ok: true };
}

export async function createLeaveRequestAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "staff");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  const parsed = createLeaveRequestSchema.safeParse(
    Object.fromEntries(formData),
  );

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<
        string,
        string[]
      >,
    };
  }

  const { school, user } = access;
  const { staffMemberId, type, startDate, endDate, reason } = parsed.data;

  const member = await prisma.staffMember.findFirst({
    where: { id: staffMemberId, schoolId: school.id, deletedAt: null },
    select: { id: true },
  });

  if (!member || !(await maySeeStaffMember(access, member.id))) {
    return {
      ok: false,
      error: "That staff member does not belong to this school.",
    };
  }

  await prisma.staffLeaveRequest.create({
    data: {
      schoolId: school.id,
      staffMemberId: member.id,
      type,
      status: LeaveStatus.PENDING,
      startDate: toUtcDate(startDate),
      endDate: toUtcDate(endDate),
      reason: reason ?? null,
      // From the session, never the form.
      requestedById: user.id,
    },
  });

  revalidatePath(`/schools/${school.id}/staff/${member.id}`);

  return { ok: true };
}

/**
 * Approves or rejects a pending request.
 *
 * Administrative: recording that someone asked for leave is day-to-day work,
 * but granting it is not.
 */
export async function decideLeaveRequestAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "staff");

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return {
      ok: false,
      error: "Only a school administrator can approve or reject leave.",
    };
  }

  const parsed = decideLeaveRequestSchema.safeParse(
    Object.fromEntries(formData),
  );

  if (!parsed.success) {
    return { ok: false, error: "That decision could not be recorded." };
  }

  const { school, user } = access;
  const { leaveRequestId, decision, decisionNote } = parsed.data;

  const request = await prisma.staffLeaveRequest.findFirst({
    where: { id: leaveRequestId, schoolId: school.id },
    select: { id: true, staffMemberId: true, status: true },
  });

  if (!request) {
    return {
      ok: false,
      error: "That leave request does not belong to this school.",
    };
  }

  if (request.status !== LeaveStatus.PENDING) {
    return { ok: false, error: "That request has already been decided." };
  }

  await prisma.staffLeaveRequest.update({
    where: { id: request.id },
    data: {
      status: decision,
      decidedById: user.id,
      decidedAt: new Date(),
      decisionNote: decisionNote ?? null,
    },
  });

  revalidatePath(`/schools/${school.id}/staff/${request.staffMemberId}`);

  return { ok: true };
}
