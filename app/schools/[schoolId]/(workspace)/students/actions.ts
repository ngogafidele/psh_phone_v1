"use server";

import { revalidatePath } from "next/cache";

import { getSchoolAccess } from "@/lib/authz";
import {
  TVET_LEVELS,
  isLevelOffered,
  sectionForLevel,
} from "@/lib/academic-levels";
import { prisma } from "@/lib/db";
import { kigaliToday } from "@/lib/excel/student-import";
import { Prisma } from "@/lib/generated/prisma/client";
import { SchoolRole, StudentStatus } from "@/lib/generated/prisma/enums";
import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { classImpactKey, deleteClass, type ClassDeleteImpact } from "@/lib/class-delete";
import { confirmsName } from "@/lib/reclassify";
import { lockStudent } from "@/lib/discipline-decisions";
import { nextStudentNumber } from "@/lib/queries/students";
import { wordingFor } from "@/lib/wording";
import {
  createClassSchema,
  createStudentSchema,
  deleteClassSchema,
  dropStudentSchema,
  enrollExistingStudentSchema,
  toUtcDate,
  updateClassSchema,
  updateStudentSchema,
} from "@/lib/schemas/students";

/**
 * Mutations for the Students feature.
 *
 * Every action repeats the same opening sequence, deliberately:
 *
 *   1. resolve the caller's access to this school (never trust the schoolId)
 *   2. re-validate the payload on the server
 *   3. confirm every referenced record belongs to that same school
 *   4. only then write
 *
 * A Server Action is a public HTTP endpoint. Anything reachable from the client
 * — the schoolId, the classId, a hidden field — is a request, not a permission.
 */

export type ActionResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const GENERIC_DENIAL = "You do not have access to this school.";

/** Unique-constraint violations become readable messages rather than a 500. */
function isUniqueViolation(error: unknown, target?: string) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }

  if (error.code !== "P2002") {
    return false;
  }

  if (!target) {
    return true;
  }

  const fields = error.meta?.target;

  return Array.isArray(fields) ? fields.includes(target) : true;
}

/**
 * A class's trade (TVET, 2026-12-09): only at a TVET level, one of this
 * school's trades, and on unless it is the class's current one. Outside TVET
 * levels any trade sent is dropped.
 */
async function resolveClassTrade(
  school: { id: string },
  level: string,
  tradeId: string | null,
  keepTradeId: string | null = null,
): Promise<{ ok: true; tradeId: string | null } | { ok: false; result: ActionResult }> {
  if (!tradeId || !TVET_LEVELS.includes(level)) {
    return { ok: true, tradeId: null };
  }

  const trade = await prisma.trade.findFirst({
    where: { id: tradeId, schoolId: school.id },
    select: { id: true, isActive: true },
  });

  if (!trade || (!trade.isActive && trade.id !== keepTradeId)) {
    const message = "Choose one of this school's trades.";
    return { ok: false, result: { ok: false, error: message, fieldErrors: { tradeId: [message] } } };
  }

  return { ok: true, tradeId: trade.id };
}

export async function createClassAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  const parsed = createClassSchema.safeParse(Object.fromEntries(formData));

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

  const { name, level, capacity, academicYearId } = parsed.data;
  const { school } = access;

  const trade = await resolveClassTrade(school, level, parsed.data.tradeId);
  if (!trade.ok) return trade.result;

  if (!isLevelOffered(level, school)) {
    return {
      ok: false,
      error: `That ${wordingFor(school).level} is not offered by this school.`,
      fieldErrors: { level: [`Choose ${wordingFor(school).aLevel} this school offers.`] },
    };
  }

  // The academic year must be this school's, not one borrowed from elsewhere.
  const academicYear = await prisma.academicYear.findFirst({
    where: { id: academicYearId, schoolId: school.id },
    select: { id: true },
  });

  if (!academicYear) {
    return {
      ok: false,
      error: "That academic year does not belong to this school.",
      fieldErrors: { academicYearId: ["Choose an academic year."] },
    };
  }

  try {
    await prisma.physicalClass.create({
      data: {
        schoolId: school.id,
        academicYearId: academicYear.id,
        name,
        level,
        section: sectionForLevel(level, school),
        capacity,
        tradeId: trade.tradeId,
        // Derived from the verified school, never accepted from the client.
        tradeSchoolId: trade.tradeId ? school.id : null,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return {
        ok: false,
        error: `A ${wordingFor(school).class} with that name already exists for this academic year.`,
        fieldErrors: { name: [`This ${wordingFor(school).class} name is already in use.`] },
      };
    }

    throw error;
  }

  revalidatePath(`/schools/${school.id}/students`);
  revalidatePath(`/schools/${school.id}`);

  return { ok: true };
}

export async function updateClassAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  const parsed = updateClassSchema.safeParse(Object.fromEntries(formData));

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

  const { classId, name, level, capacity, academicYearId } = parsed.data;
  const { school } = access;

  if (!isLevelOffered(level, school)) {
    return {
      ok: false,
      error: `That ${wordingFor(school).level} is not offered by this school.`,
      fieldErrors: { level: [`Choose ${wordingFor(school).aLevel} this school offers.`] },
    };
  }

  const [existing, academicYear] = await Promise.all([
    prisma.physicalClass.findFirst({
      where: { id: classId, schoolId: school.id },
      select: { id: true, tradeId: true },
    }),
    prisma.academicYear.findFirst({
      where: { id: academicYearId, schoolId: school.id },
      select: { id: true },
    }),
  ]);

  if (!existing) {
    return { ok: false, error: `That ${wordingFor(school).class} does not belong to this school.` };
  }

  if (!academicYear) {
    return {
      ok: false,
      error: "That academic year does not belong to this school.",
      fieldErrors: { academicYearId: ["Choose an academic year."] },
    };
  }

  const trade = await resolveClassTrade(school, level, parsed.data.tradeId, existing.tradeId);
  if (!trade.ok) return trade.result;

  // A level's marks are on its trade's modules; another trade would take
  // them out of its results.
  if (trade.tradeId !== existing.tradeId && existing.tradeId) {
    const markedOnTrade = await prisma.markSheet.count({
      where: { schoolId: school.id, classId: existing.id, subject: { tradeId: existing.tradeId } },
    });
    if (markedOnTrade > 0) {
      const message = `This ${wordingFor(school).class} already has marks on its trade's modules, so its trade cannot change.`;
      return { ok: false, error: message, fieldErrors: { tradeId: [message] } };
    }
  }

  try {
    await prisma.physicalClass.update({
      where: { id: existing.id },
      data: {
        name,
        level,
        section: sectionForLevel(level, school),
        capacity,
        academicYearId: academicYear.id,
        tradeId: trade.tradeId,
        tradeSchoolId: trade.tradeId ? school.id : null,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return {
        ok: false,
        error: `A ${wordingFor(school).class} with that name already exists for this academic year.`,
        fieldErrors: { name: [`This ${wordingFor(school).class} name is already in use.`] },
      };
    }

    throw error;
  }

  revalidatePath(`/schools/${school.id}/students`);
  revalidatePath(`/schools/${school.id}/students/classes/${existing.id}`);

  return { ok: true };
}

/**
 * Registers a student, and nothing more.
 *
 * Registration and enrolment are deliberately separate steps: this gives the
 * student their record and their student number, and the class pages decide
 * where they sit. A student therefore legitimately exists with no class —
 * newly admitted, between classes, or finished — which is why the roster at
 * /students/list shows enrolment status rather than assuming it.
 */
export async function createStudentAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  const parsed = createStudentSchema.safeParse(Object.fromEntries(formData));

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

  // `nextStudentNumber` reads the highest issued number; it does not reserve
  // it. Two registrations landing together therefore race, and the loser is
  // rejected by the unique index rather than silently overwriting anyone — so
  // the fix is to ask again and retry, not to lock a table on every admission.
  let created = false;

  for (let attempt = 0; attempt < 5 && !created; attempt++) {
    const studentNumber = await nextStudentNumber(school.id);

    try {
      await prisma.student.create({
        data: {
          schoolId: school.id,
          studentNumber,
          name: data.name,
          gender: data.gender ?? null,
          dateOfBirth: data.dateOfBirth ? toUtcDate(data.dateOfBirth) : null,
          // Left blank, today — as the Excel import does.
          admissionDate: toUtcDate(data.admissionDate ?? kigaliToday()),
          status: data.status,
          phone: data.phone ?? null,
          email: data.email ?? null,
          parent1Name: data.parent1Name ?? null,
          parent1Phone: data.parent1Phone ?? null,
          parent2Name: data.parent2Name ?? null,
          parent2Phone: data.parent2Phone ?? null,
          district: data.district ?? null,
          sector: data.sector ?? null,
          cell: data.cell ?? null,
          village: data.village ?? null,
        },
      });

      created = true;
    } catch (error) {
      if (!isUniqueViolation(error, "studentNumber")) {
        throw error;
      }
      // Someone else took this number in the meantime; loop and take the next.
    }
  }

  if (!created) {
    return {
      ok: false,
      error:
        "Could not assign a student ID just now — too many students were being registered at once. Try again.",
    };
  }

  revalidatePath(`/schools/${school.id}/students`);
  revalidatePath(`/schools/${school.id}/students/list`);

  return { ok: true };
}

/**
 * Corrects a registered student's details.
 *
 * Administrators only. A student's name, date of birth and Parent 1 number are
 * what rosters, discipline notices and parent SMS are built from, so changing
 * them is a records decision, not a day-to-day one — staff can still register.
 *
 * The student number is never touched (the schema does not accept one), and
 * neither is enrolment: moving a student between classes stays on the class
 * pages, where the history of the move is kept. Setting a status such as
 * Transferred does not end a class placement by itself.
 *
 * Omitted optional fields are cleared rather than kept: the form always posts
 * every field, so an empty one means the admin emptied it. The admission date
 * is the exception: it cannot be empty, so a blank one is left as it was.
 */
export async function updateStudentAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  if (access.role === SchoolRole.STAFF) {
    return {
      ok: false,
      error: "Only a school administrator can edit a student's details.",
    };
  }

  const parsed = updateStudentSchema.safeParse(Object.fromEntries(formData));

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
  const { studentId, ...data } = parsed.data;

  // Scoped to the resolved school in the write itself: another school's
  // student matches nothing, and is reported as not found. An expelled
  // student keeps Expelled whatever the form sends (2026-11-28): only
  // deleting the decision takes it back. The status is written only where
  // the row is not Expelled, so an expulsion meanwhile is not undone. One
  // batch, so both writes land or neither does.
  const where = { id: studentId, schoolId: school.id, deletedAt: null };
  const [, { count }] = await prisma.$transaction([
    prisma.student.updateMany({
      where: { ...where, status: { not: StudentStatus.EXPELLED } },
      data: { status: data.status },
    }),
    prisma.student.updateMany({
      where,
      data: {
        name: data.name,
        gender: data.gender ?? null,
        dateOfBirth: data.dateOfBirth ? toUtcDate(data.dateOfBirth) : null,
        // A student always has an admission date, so a blank one keeps the
        // stored date rather than clearing it.
        admissionDate: data.admissionDate ? toUtcDate(data.admissionDate) : undefined,
        phone: data.phone ?? null,
        email: data.email ?? null,
        parent1Name: data.parent1Name ?? null,
        parent1Phone: data.parent1Phone ?? null,
        parent2Name: data.parent2Name ?? null,
        parent2Phone: data.parent2Phone ?? null,
        district: data.district ?? null,
        sector: data.sector ?? null,
        cell: data.cell ?? null,
        village: data.village ?? null,
      },
    }),
  ]);

  if (count === 0) {
    return { ok: false, error: "That student was not found." };
  }

  // A student's name and status show up across the school — rosters, class
  // pages, discipline, messaging, the header search — so the whole school's
  // subtree is revalidated rather than a list of paths that would drift.
  revalidatePath(`/schools/${school.id}`, "layout");

  return { ok: true };
}

/**
 * Moves a student who already exists in this school into this class.
 *
 * Their current enrolment is ended rather than deleted, so the history survives
 * — and the partial unique index in the initial migration guarantees they never
 * end up actively enrolled in two classes for the same year.
 */
export async function enrollExistingStudentAction(
  schoolId: string,
  classId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  const parsed = enrollExistingStudentSchema.safeParse(
    Object.fromEntries(formData),
  );

  if (!parsed.success) {
    return {
      ok: false,
      error: "Choose a student to move.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<
        string,
        string[]
      >,
    };
  }

  const { school } = access;

  const [target, student] = await Promise.all([
    prisma.physicalClass.findFirst({
      where: { id: classId, schoolId: school.id },
      select: { id: true, academicYearId: true, capacity: true },
    }),
    // Scoped to the school: another school's studentId simply is not found.
    prisma.student.findFirst({
      where: { id: parsed.data.studentId, schoolId: school.id, deletedAt: null },
      select: { id: true },
    }),
  ]);

  if (!target) {
    return { ok: false, error: `That ${wordingFor(school).class} does not belong to this school.` };
  }

  if (!student) {
    return { ok: false, error: "That student does not belong to this school." };
  }

  const enrolled = await prisma.studentClassEnrollment.count({
    where: { classId: target.id, schoolId: school.id, isActive: true },
  });

  if (enrolled >= target.capacity) {
    return {
      ok: false,
      error: `This ${wordingFor(school).class} is full (${enrolled} of ${target.capacity}). Raise the capacity before adding more students.`,
    };
  }

  // An expelled student is never enrolled (2026-11-28). Checked under the
  // student's row lock, the one a decision takes, so an expulsion cannot slip
  // in between the check and the enrolment.
  const refused = await prisma.$transaction(async (tx) => {
    const locked = await lockStudent(tx, school.id, student.id);

    if (!locked) {
      return "That student does not belong to this school.";
    }

    if (locked.status === StudentStatus.EXPELLED) {
      return `${locked.name} is expelled and cannot be enrolled. Deleting the decision that expelled them gives back their earlier status.`;
    }

    await tx.studentClassEnrollment.updateMany({
      where: {
        studentId: student.id,
        schoolId: school.id,
        academicYearId: target.academicYearId,
        isActive: true,
      },
      data: { isActive: false, endedAt: new Date() },
    });

    const previous = await tx.studentClassEnrollment.findFirst({
      where: {
        studentId: student.id,
        classId: target.id,
        academicYearId: target.academicYearId,
      },
      select: { id: true },
    });

    // Returning to a class they were in earlier in the year reactivates that
    // row, because (studentId, classId, academicYearId) is unique.
    if (previous) {
      await tx.studentClassEnrollment.update({
        where: { id: previous.id },
        data: { isActive: true, endedAt: null },
      });
      return null;
    }

    await tx.studentClassEnrollment.create({
      data: {
        schoolId: school.id,
        studentId: student.id,
        classId: target.id,
        academicYearId: target.academicYearId,
        isActive: true,
      },
    });

    return null;
  }, TRANSACTION_OPTIONS);

  if (refused) {
    return { ok: false, error: refused };
  }

  revalidatePath(`/schools/${school.id}/students`);
  revalidatePath(`/schools/${school.id}/students/list`);
  revalidatePath(`/schools/${school.id}/students/classes/${target.id}`);

  return { ok: true };
}

/**
 * Removes a student from a class, without removing the student.
 *
 * The enrolment is ended (isActive=false, endedAt set) rather than deleted, the
 * same way a transfer ends one: the record of who sat in which class, and
 * until when, is exactly the thing a school needs back later. Discipline
 * records made while they were in the class reference the student and the
 * term, not the enrolment, so they are untouched.
 *
 * Afterwards the student keeps their record and their student number, and
 * shows as "Not enrolled" on the students list until someone places them
 * again. That is a supported resting state, not an orphan.
 */
export async function dropStudentAction(
  schoolId: string,
  classId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  const parsed = dropStudentSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Choose a student to remove.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<
        string,
        string[]
      >,
    };
  }

  const { school } = access;

  // Both ids are scoped to the resolved school: another school's class or
  // student is simply not found, never someone else's row to end.
  const [target, student] = await Promise.all([
    prisma.physicalClass.findFirst({
      where: { id: classId, schoolId: school.id },
      select: { id: true },
    }),
    prisma.student.findFirst({
      where: { id: parsed.data.studentId, schoolId: school.id, deletedAt: null },
      select: { id: true },
    }),
  ]);

  if (!target) {
    return { ok: false, error: `That ${wordingFor(school).class} does not belong to this school.` };
  }

  if (!student) {
    return { ok: false, error: "That student does not belong to this school." };
  }

  // Scoped to this class, so a student who has since been moved elsewhere does
  // not have their current enrolment ended by a stale button.
  const ended = await prisma.studentClassEnrollment.updateMany({
    where: {
      schoolId: school.id,
      studentId: student.id,
      classId: target.id,
      isActive: true,
    },
    data: { isActive: false, endedAt: new Date() },
  });

  if (ended.count === 0) {
    return {
      ok: false,
      error: `That student is no longer in this ${wordingFor(school).class}.`,
    };
  }

  revalidatePath(`/schools/${school.id}/students`);
  revalidatePath(`/schools/${school.id}/students/list`);
  revalidatePath(`/schools/${school.id}/students/classes/${target.id}`);

  return { ok: true };
}

export type DeleteClassResult =
  | { ok: true; className: string; deleted: ClassDeleteImpact }
  | {
      ok: false;
      error: string;
      /** Set when the person must confirm: what would be deleted. */
      confirm?: { className: string; yearName: string; impact: ClassDeleteImpact; impactKey: string };
    };

/**
 * Deletes a class of the current (or a later) school year, with its
 * enrolments, marks, report-card notes, posts, lessons and whole-class
 * discipline entries; its students are kept, Not enrolled
 * (`deleteClass`, lib/class-delete.ts). Administrators and System Monitors
 * only. The first call answers with the counts; the delete is made by a second
 * call carrying the class's name and those same counts.
 */
export async function deleteClassAction(
  schoolId: string,
  formData: FormData,
): Promise<DeleteClassResult> {
  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  const w = wordingFor(access.school);

  if (access.role === SchoolRole.STAFF) {
    return { ok: false, error: `Only a school administrator can delete ${w.aClass}.` };
  }

  const parsed = deleteClassSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return { ok: false, error: `That ${w.class} could not be identified.` };
  }

  const outcome = await deleteClass(prisma, {
    schoolId: access.school.id,
    classId: parsed.data.classId,
    confirmName: parsed.data.confirmName,
    confirmedImpact: parsed.data.confirmedImpact,
  });

  if (!outcome.ok) {
    if (outcome.reason === "not-found") {
      return { ok: false, error: `That ${w.class} does not belong to this school.` };
    }

    if (outcome.reason === "past-year") {
      return {
        ok: false,
        error: `${outcome.className} belongs to ${outcome.yearName}, a finished school year. Its results and report cards are kept, so it cannot be deleted.`,
      };
    }

    const typedSomething = Boolean(parsed.data.confirmName);

    return {
      ok: false,
      error: !typedSomething
        ? `Deleting ${w.aClass} deletes data. Check what will go, then confirm.`
        : confirmsName(parsed.data.confirmName, outcome.className)
          ? "What this deletes has changed since you looked. Check it again."
          : `Type the ${w.class}'s name exactly as shown to confirm.`,
      confirm: {
        className: outcome.className,
        yearName: outcome.yearName,
        impact: outcome.impact,
        impactKey: classImpactKey(outcome.impact),
      },
    };
  }

  // Students, Discipline, Studies, Timetable, Staff and the dashboard all list classes.
  revalidatePath(`/schools/${access.school.id}`, "layout");

  return { ok: true, className: outcome.className, deleted: outcome.deleted };
}
