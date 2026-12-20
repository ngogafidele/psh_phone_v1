import { z } from "zod";

// Relative rather than the "@/" alias so this pure-validation module can also
// be imported by the verification script, which runs under plain node without
// the bundler's path mapping.
import {
  EmploymentType,
  Gender,
  LeaveStatus,
  LeaveType,
  SchoolRole,
  StaffAssignmentRole,
  StaffAttendanceStatus,
  StaffPosition,
  StaffStatus,
} from "../generated/prisma/enums.ts";
import { normaliseRwandanPhone } from "../messaging/provider.ts";
import { hasLeft } from "../staff.ts";
import { NO_CONTACT_MESSAGE } from "./account-contact.ts";
import { personName } from "./students.ts";

/**
 * Shared by the client forms and the Server Actions. No server-only imports, so
 * the same rules run in the browser for feedback and on the server as the
 * actual control.
 *
 * Note what is absent: `schoolId` and `subjectSchoolId`. Neither is ever
 * accepted from the client — the action derives both from the school it has
 * already verified the caller may act in.
 */

const optionalId = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === "" ? undefined : value));

export const createAssignmentSchema = z
  .object({
    staffMemberId: z.string().trim().min(1, "Choose a staff member."),
    classId: z.string().trim().min(1, "Choose a class."),
    subjectId: optionalId,
    role: z.enum(StaffAssignmentRole, { message: "Choose a role." }),
  })
  .superRefine((value, ctx) => {
    // A class-teacher post covers the whole class, so pairing it with a single
    // subject is contradictory — and the database index treats two null
    // subjects as equal precisely so that post can only exist once.
    if (value.role === StaffAssignmentRole.CLASS_TEACHER && value.subjectId) {
      ctx.addIssue({
        code: "custom",
        path: ["subjectId"],
        message: "A class teacher post covers the whole class — leave the subject blank.",
      });
    }

    if (value.role === StaffAssignmentRole.SUBJECT_TEACHER && !value.subjectId) {
      ctx.addIssue({
        code: "custom",
        path: ["subjectId"],
        message: "Choose the subject being taught.",
      });
    }
  });

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;

export const endAssignmentSchema = z.object({
  assignmentId: z.string().trim().min(1),
});

export type EndAssignmentInput = z.infer<typeof endAssignmentSchema>;

// ---------------------------------------------------------------------------
// Attendance and leave
// ---------------------------------------------------------------------------

/**
 * Date inputs hand back "YYYY-MM-DD". Keeping it a string through validation
 * and converting at the boundary avoids the timezone drift you get from letting
 * the runtime parse a bare date in local time.
 *
 * Deliberately duplicated from the students schema rather than extracted into a
 * shared module: that would mean editing working Students code for the benefit
 * of a new feature.
 */
const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.");

export function toUtcDate(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

const optionalNote = z
  .string()
  .trim()
  .max(500, "Keep notes under 500 characters.")
  .optional()
  .transform((value) => (value === "" ? undefined : value));

/**
 * Recording one day for one staff member.
 *
 * There is no `termId`: the action resolves the term from the date against this
 * school's own calendar. A client-supplied term could point at another school's
 * or simply not contain the date.
 */
export const recordAttendanceSchema = z
  .object({
    staffMemberId: z.string().trim().min(1, "Choose a staff member."),
    date: dateString,
    status: z.enum(StaffAttendanceStatus, { message: "Choose a status." }),
    minutesLate: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value === "" || value === undefined ? undefined : Number(value)))
      .refine(
        (value) => value === undefined || (Number.isInteger(value) && value > 0 && value <= 600),
        "Enter the minutes late as a whole number above zero.",
      ),
    notes: optionalNote,
  })
  .superRefine((value, ctx) => {
    // Mirrors the database CHECK: minutes are meaningful only on a LATE record.
    if (value.status === StaffAttendanceStatus.LATE && !value.minutesLate) {
      ctx.addIssue({
        code: "custom",
        path: ["minutesLate"],
        message: "Record how many minutes late.",
      });
    }

    if (value.status !== StaffAttendanceStatus.LATE && value.minutesLate) {
      ctx.addIssue({
        code: "custom",
        path: ["minutesLate"],
        message: "Minutes late only apply to a late record.",
      });
    }
  });

export type RecordAttendanceInput = z.infer<typeof recordAttendanceSchema>;

export const createLeaveRequestSchema = z
  .object({
    staffMemberId: z.string().trim().min(1, "Choose a staff member."),
    type: z.enum(LeaveType, { message: "Choose a leave type." }),
    startDate: dateString,
    endDate: dateString,
    reason: optionalNote,
  })
  .superRefine((value, ctx) => {
    if (value.endDate < value.startDate) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "Leave cannot end before it starts.",
      });
    }
  });

export type CreateLeaveRequestInput = z.infer<typeof createLeaveRequestSchema>;

/**
 * Approving or rejecting. Only these two outcomes are decisions — cancelling is
 * a separate act by the requester, not an approval outcome.
 */
export const decideLeaveRequestSchema = z.object({
  leaveRequestId: z.string().trim().min(1),
  decision: z.enum([LeaveStatus.APPROVED, LeaveStatus.REJECTED], {
    message: "Choose approve or reject.",
  }),
  decisionNote: optionalNote,
});

export type DecideLeaveRequestInput = z.infer<typeof decideLeaveRequestSchema>;

// ---------------------------------------------------------------------------
// Adding a staff member
// ---------------------------------------------------------------------------

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === "" ? undefined : value));

const optionalDate = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === "" ? undefined : value))
  .refine(
    (value) => value === undefined || /^\d{4}-\d{2}-\d{2}$/.test(value),
    "Enter a valid date.",
  );

/** Unticked checkboxes submit nothing at all, so a missing key means false. */
const checkbox = z
  .union([z.literal("on"), z.literal("true"), z.literal("false")])
  .optional()
  .transform((value) => value === "on" || value === "true");

/**
 * Adding a staff member, optionally with a login.
 *
 * Absent on purpose: `staffNumber`, which the server issues; `status`, which
 * starts ACTIVE; and anything about the login's role or password. The account
 * is always created as STAFF, with a setup link on which its holder chooses a
 * password (and, with no email, a username or email) — appointing an
 * administrator is not something this form can do.
 */
/** The staff record's own fields, shared by adding and editing. */
const staffDetailsFields = {
  name: personName,
  gender: z.enum(Gender, { message: "Choose a gender." }),
  dateOfBirth: optionalDate,
  phone: optionalText(30),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(160)
    .optional()
    .transform((value) => (value === "" ? undefined : value))
    .refine(
      (value) => value === undefined || z.string().email().safeParse(value).success,
      "Enter a valid email address.",
    ),
  position: z.enum(StaffPosition, { message: "Choose a position." }),
  /** The title typed in when the position is Other (2026-12-11). */
  positionOther: optionalText(60),
  employmentType: z.enum(EmploymentType, {
    message: "Choose an employment type.",
  }),
  department: optionalText(80),
  qualification: optionalText(120),
  hireDate: dateString,
};

/** Other needs its title typed in; the field is hidden for any other position. */
function checkPositionOther(
  value: { position: StaffPosition; positionOther?: string },
  ctx: z.RefinementCtx,
) {
  if (value.position === StaffPosition.OTHER && !value.positionOther) {
    ctx.addIssue({ code: "custom", path: ["positionOther"], message: "Type the position." });
  }
}

/** A title sent with any position but Other is dropped, as the database insists. */
function withoutStrayTitle<T extends { position: StaffPosition; positionOther?: string }>(value: T): T {
  return value.position === StaffPosition.OTHER ? value : { ...value, positionOther: undefined };
}

export const createStaffMemberSchema = z
  .object({
    ...staffDetailsFields,
    createLogin: checkbox,
  })
  .superRefine((value, ctx) => {
    checkPositionOther(value, ctx);

    // A login needs somewhere to send its link: the email, or the phone when it
    // is a Rwandan mobile. The phone itself stays free text on the staff record.
    if (value.createLogin && !value.email && !(value.phone && normaliseRwandanPhone(value.phone))) {
      ctx.addIssue({ code: "custom", path: ["email"], message: NO_CONTACT_MESSAGE });
    }
  })
  .transform(withoutStrayTitle);

export type CreateStaffMemberInput = z.infer<typeof createStaffMemberSchema>;

/**
 * Editing a staff member's details (2026-12-11): the same fields, plus their
 * status and, once they have left, the day they did. An end date sent with any
 * other status is dropped, not refused: the field is hidden then, and a status
 * set back to Active clears it. Which staff member is bound on the server.
 */
export const updateStaffMemberSchema = z
  .object({
    ...staffDetailsFields,
    status: z.enum(StaffStatus, { message: "Choose a status." }),
    endDate: optionalDate,
  })
  .superRefine((value, ctx) => {
    checkPositionOther(value, ctx);

    if (!hasLeft(value.status)) {
      return;
    }

    if (!value.endDate) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "Enter the day they left.",
      });
    } else if (value.endDate < value.hireDate) {
      // ISO dates compare correctly as text.
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "The end date cannot be before the hire date.",
      });
    }
  })
  .transform((value) => ({
    ...withoutStrayTitle(value),
    endDate: hasLeft(value.status) ? value.endDate : undefined,
  }));

export type UpdateStaffMemberInput = z.infer<typeof updateStaffMemberSchema>;

/** A login's role in one school. These two are the only school roles. */
export const changeStaffRoleSchema = z.object({
  role: z.enum(SchoolRole, { message: "Choose a role." }),
});
