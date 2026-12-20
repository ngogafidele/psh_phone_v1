"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";

import { TVET_LEVELS, isLevelOffered } from "@/lib/academic-levels";
import { getFeatureAccess } from "@/lib/authz";
import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import type { Prisma, School } from "@/lib/generated/prisma/client";
import { ModuleKind } from "@/lib/generated/prisma/enums";
import { moduleWeight, readTradeTeachers, TRADE_TEACHER_FIELD } from "@/lib/modules";
import { isUniqueViolation } from "@/lib/prisma-errors";
import { getAcademicContext } from "@/lib/queries/academic";
import { canManageStudies } from "@/lib/queries/staff";
import { canTeachSubjects } from "@/lib/staff";
import { deleteModule, moduleImpactKey, type ModuleDeleteImpact } from "@/lib/module-delete";
import { confirmsName } from "@/lib/reclassify";
import {
  deleteModuleSchema,
  moduleSchema,
  subjectSchema,
  toggleSubjectSchema,
  updateModuleSchema,
  updateSubjectSchema,
} from "@/lib/schemas/studies";
import { wordingFor } from "@/lib/wording";

/**
 * Mutations for the Studies feature: the subjects of each level.
 *
 * Administrators, System Monitors and the school's Director of Studies
 * (`managesStudies`); other staff can view. The school always comes from
 * `getSchoolAccess`, the level a subject is added at must be one that school
 * offers, and a subject id from the form is only looked up inside the school.
 *
 * A subject may have a teacher at its level for the current academic year
 * (`SubjectTeacher`, 2026-10-25): chosen when it is added or edited, from the
 * school's teaching staff still in post. Changing or removing the teacher ends
 * the current row rather than deleting it. A TVET module shared by several
 * trades may also have a teacher of its own in each (2026-12-15).
 */

export type ActionResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const GENERIC_DENIAL = "You do not have access to this school.";
function managersOnly(school: School) {
  return `Only a school administrator or the Director of Studies can manage ${wordingFor(school).subjects}.`;
}

function fieldErrorsOf(error: z.ZodError<unknown>) {
  return error.flatten().fieldErrors as Record<string, string[]>;
}

async function managerAccess(schoolId: string) {
  const access = await getFeatureAccess(schoolId, "studies");

  if (!access) {
    return { ok: false as const, error: GENERIC_DENIAL };
  }

  if (!(await canManageStudies(access))) {
    return { ok: false as const, error: managersOnly(access.school) };
  }

  return { ok: true as const, access };
}

function duplicateResult(error: unknown, school: School): ActionResult | null {
  const w = wordingFor(school);
  // A TVET module is unique within its RTQF level and trade.
  const where = w.isTvet ? "this RTQF level and trade" : "this level";

  if (isUniqueViolation(error, "Subject_schoolId_level_code_key")) {
    return {
      ok: false,
      error: `Another ${w.subject} in ${where} already uses that code.`,
      fieldErrors: { code: [`That code is already in use in ${where}.`] },
    };
  }

  if (isUniqueViolation(error, "Subject_schoolId_level_name_key")) {
    return {
      ok: false,
      error: w.isTvet
        ? "This RTQF level and trade already have a module with that name."
        : "This level already has a subject with that name.",
      fieldErrors: { name: [`That name is already in use in ${where}.`] },
    };
  }

  return null;
}

/** A trade's own teacher of a shared module; null for none of its own. */
type TradeTeacher = { tradeId: string; staffMemberId: string | null };

/** What a subject form gives, at any level: a TVET module's extra fields too. */
type SubjectFields = {
  name: string;
  code: string | null;
  maxMarks: number;
  periodsPerWeek: number | null;
  teacherId: string | undefined;
  /** A shared module's own teacher in each trade; empty for any other. */
  tradeTeachers: TradeTeacher[];
  tradeId: string | null;
  kind: ModuleKind | null;
  credits: number | null;
};

type ParsedSubject =
  | { ok: true; subjectId?: string; fields: SubjectFields }
  | { ok: false; result: ActionResult };

/**
 * Reads the form for a subject at `level`. At a TVET level it is a module
 * (`moduleSchema`): credits instead of maximum marks, its weight being
 * credits x 10, a kind, and an optional trade that a complementary module
 * never has. Elsewhere it is a subject as before, with no trade, kind or
 * credits. The trade, when given, must be one of this school's, and on if
 * it is not the module's current one (`keepTradeId`).
 */
async function parseSubjectForm(
  schoolId: string,
  level: string,
  formData: FormData,
  options: { update: boolean; keepTradeId?: string | null },
): Promise<ParsedSubject> {
  const values = Object.fromEntries(formData);

  if (!TVET_LEVELS.includes(level)) {
    const parsed = (options.update ? updateSubjectSchema : subjectSchema).safeParse(values);
    if (!parsed.success) {
      return {
        ok: false,
        result: { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) },
      };
    }
    const data = parsed.data;
    return {
      ok: true,
      subjectId: "subjectId" in data ? (data.subjectId as string) : undefined,
      fields: {
        name: data.name,
        code: data.code ?? null,
        maxMarks: data.maxMarks,
        periodsPerWeek: data.periodsPerWeek,
        teacherId: data.teacherId,
        tradeTeachers: [],
        tradeId: null,
        kind: null,
        credits: null,
      },
    };
  }

  const parsed = (options.update ? updateModuleSchema : moduleSchema).safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      result: { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) },
    };
  }
  const data = parsed.data;
  const tradeId = data.kind === ModuleKind.COMPLEMENTARY ? null : data.tradeId;

  if (tradeId) {
    const trade = await prisma.trade.findFirst({
      where: { id: tradeId, schoolId },
      select: { id: true, isActive: true },
    });

    if (!trade || (!trade.isActive && trade.id !== options.keepTradeId)) {
      const message = "Choose one of this school's trades.";
      return { ok: false, result: { ok: false, error: message, fieldErrors: { tradeId: [message] } } };
    }
  }

  return {
    ok: true,
    subjectId: "subjectId" in data ? (data.subjectId as string) : undefined,
    fields: {
      name: data.name,
      code: data.code ?? null,
      maxMarks: moduleWeight(data.credits),
      periodsPerWeek: data.periodsPerWeek,
      teacherId: data.teacherId,
      tradeTeachers: tradeId ? [] : readTradeTeachers(values),
      tradeId,
      kind: data.kind,
      credits: data.credits,
    },
  };
}

type TeacherChoice =
  | { ok: true; academicYearId: string | null; staffMemberId: string | null }
  | { ok: false; result: ActionResult };

function teacherError(message: string): TeacherChoice {
  return {
    ok: false,
    result: { ok: false, error: message, fieldErrors: { teacherId: [message] } },
  };
}

/**
 * The teacher chosen on the form, checked against the school: a staff member
 * of this school, not deleted, who can teach (`canTeachSubjects`). `keepId` is
 * the subject's current teacher, accepted unchanged even if no longer
 * eligible, so editing only a name never takes the teacher off.
 */
async function resolveTeacher(
  schoolId: string,
  teacherId: string | undefined,
  keepId: string | null = null,
): Promise<TeacherChoice> {
  const { academicYear } = await getAcademicContext(schoolId);

  if (!teacherId) {
    return { ok: true, academicYearId: academicYear?.id ?? null, staffMemberId: null };
  }

  if (!academicYear) {
    return teacherError("This school has no academic year yet, so no teacher can be recorded.");
  }

  const member = await prisma.staffMember.findFirst({
    where: { id: teacherId, schoolId, deletedAt: null },
    select: { id: true, position: true, status: true },
  });

  if (!member || (member.id !== keepId && !canTeachSubjects(member))) {
    return teacherError("Choose a teacher from this school's teaching staff.");
  }

  return { ok: true, academicYearId: academicYear.id, staffMemberId: member.id };
}

/**
 * The trades' own teachers chosen for a shared module, checked as
 * `resolveTeacher` checks the module's: each trade is this school's, and on
 * unless it already has a teacher here; each teacher can teach, unless they
 * are that trade's teacher already. Returns the problem, or null.
 */
async function tradeTeachersProblem(
  schoolId: string,
  choices: TradeTeacher[],
  academicYearId: string | null,
  subjectId: string | null,
): Promise<ActionResult | null> {
  const chosen = choices.filter((choice) => choice.staffMemberId !== null);
  if (choices.length === 0) return null;

  const refuse = (tradeId: string, message: string): ActionResult => ({
    ok: false,
    error: message,
    fieldErrors: { [`${TRADE_TEACHER_FIELD}${tradeId}`]: [message] },
  });

  if (!academicYearId) {
    return chosen[0]
      ? refuse(chosen[0].tradeId, "This school has no academic year yet, so no teacher can be recorded.")
      : null;
  }

  const [trades, members, current] = await Promise.all([
    prisma.trade.findMany({
      where: { schoolId, id: { in: choices.map((choice) => choice.tradeId) } },
      select: { id: true, isActive: true },
    }),
    prisma.staffMember.findMany({
      where: { schoolId, deletedAt: null, id: { in: chosen.map((choice) => choice.staffMemberId!) } },
      select: { id: true, position: true, status: true },
    }),
    subjectId
      ? prisma.subjectTeacher.findMany({
          where: { schoolId, subjectId, academicYearId, isActive: true, tradeId: { not: null } },
          select: { tradeId: true, staffMemberId: true },
        })
      : [],
  ]);

  for (const choice of choices) {
    const trade = trades.find((row) => row.id === choice.tradeId);
    const now = current.find((row) => row.tradeId === choice.tradeId);

    if (!trade || (choice.staffMemberId && !trade.isActive && !now)) {
      return refuse(choice.tradeId, "Choose one of this school's trades.");
    }

    if (choice.staffMemberId && choice.staffMemberId !== now?.staffMemberId) {
      const member = members.find((row) => row.id === choice.staffMemberId);
      if (!member || !canTeachSubjects(member)) {
        return refuse(choice.tradeId, "Choose a teacher from this school's teaching staff.");
      }
    }
  }

  return null;
}

/** The subject's current teacher this academic year, if any (not a trade's own). */
async function currentTeacherId(subjectId: string, schoolId: string) {
  const { academicYear } = await getAcademicContext(schoolId);

  if (!academicYear) {
    return null;
  }

  const row = await prisma.subjectTeacher.findFirst({
    where: { subjectId, schoolId, academicYearId: academicYear.id, tradeId: null, isActive: true },
    select: { staffMemberId: true },
  });

  return row?.staffMemberId ?? null;
}

/**
 * Makes `staffMemberId` the subject's teacher for the year, or nobody: ends
 * the current row when it names someone else, then records the new one. With a
 * trade, its own teacher there; with none, the teacher everywhere else.
 */
async function setSubjectTeacher(
  tx: Prisma.TransactionClient,
  where: { schoolId: string; subjectId: string; academicYearId: string; tradeId: string | null },
  staffMemberId: string | null,
  assignedById: string,
) {
  await tx.subjectTeacher.updateMany({
    where: {
      ...where,
      isActive: true,
      ...(staffMemberId ? { staffMemberId: { not: staffMemberId } } : {}),
    },
    data: { isActive: false, endedAt: new Date() },
  });

  if (!staffMemberId) {
    return;
  }

  const kept = await tx.subjectTeacher.count({ where: { ...where, isActive: true } });

  if (kept === 0) {
    await tx.subjectTeacher.create({
      data: {
        ...where,
        // Derived from the verified school, never accepted from the client.
        tradeSchoolId: where.tradeId ? where.schoolId : null,
        staffMemberId,
        assignedById,
      },
    });
  }
}

function teacherRace(school: School): ActionResult {
  return {
    ok: false,
    error: `Someone else changed this ${wordingFor(school).subject}'s teacher at the same moment. Check it and try again.`,
  };
}

function revalidateStudies(schoolId: string) {
  revalidatePath(`/schools/${schoolId}/studies`, "layout");
  // Staff assignment forms list the active subjects.
  revalidatePath(`/schools/${schoolId}/staff`, "layout");
  // Class timetables offer the subjects and count their weekly periods.
  revalidatePath(`/schools/${schoolId}/timetable`, "layout");
}

export async function createSubjectAction(
  schoolId: string,
  level: string,
  formData: FormData,
): Promise<ActionResult> {
  const gate = await managerAccess(schoolId);
  if (!gate.ok) return gate;

  const { access } = gate;

  if (!isLevelOffered(level, access.school)) {
    return { ok: false, error: `This school does not teach that ${wordingFor(access.school).level}.` };
  }

  const parsed = await parseSubjectForm(access.school.id, level, formData, { update: false });
  if (!parsed.ok) return parsed.result;
  const { fields } = parsed;

  const teacher = await resolveTeacher(access.school.id, fields.teacherId);
  if (!teacher.ok) return teacher.result;

  const tradeProblem = await tradeTeachersProblem(
    access.school.id,
    fields.tradeTeachers,
    teacher.academicYearId,
    null,
  );
  if (tradeProblem) return tradeProblem;

  try {
    await prisma.$transaction(async (tx) => {
      const subject = await tx.subject.create({
        data: {
          schoolId: access.school.id,
          level,
          name: fields.name,
          code: fields.code,
          maxMarks: fields.maxMarks,
          periodsPerWeek: fields.periodsPerWeek,
          tradeId: fields.tradeId,
          // Derived from the verified school, never accepted from the client.
          tradeSchoolId: fields.tradeId ? access.school.id : null,
          kind: fields.kind,
          credits: fields.credits,
        },
        select: { id: true },
      });

      const academicYearId = teacher.academicYearId;
      if (academicYearId) {
        const rows = [{ tradeId: null, staffMemberId: teacher.staffMemberId }, ...fields.tradeTeachers];
        await tx.subjectTeacher.createMany({
          data: rows.flatMap(({ tradeId, staffMemberId }) =>
            staffMemberId
              ? [
                  {
                    schoolId: access.school.id,
                    subjectId: subject.id,
                    academicYearId,
                    tradeId,
                    tradeSchoolId: tradeId ? access.school.id : null,
                    staffMemberId,
                    assignedById: access.user.id,
                  },
                ]
              : [],
          ),
        });
      }
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    const duplicate = duplicateResult(error, access.school);
    if (duplicate) return duplicate;
    throw error;
  }

  revalidateStudies(access.school.id);

  return { ok: true };
}

/**
 * Renames a subject, changes its code, maximum marks or weekly periods, and sets or removes
 * its teacher for the current academic year. Its level never changes.
 */
export async function updateSubjectAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const gate = await managerAccess(schoolId);
  if (!gate.ok) return gate;

  const { access } = gate;
  const school = access.school;
  const w = wordingFor(school);

  // The subject's level decides which form it has (a module at TVET), so it
  // is looked up first, inside this school.
  const existing = await prisma.subject.findFirst({
    where: { id: String(formData.get("subjectId") ?? ""), schoolId: school.id },
    select: { id: true, level: true, tradeId: true, _count: { select: { markSheets: true } } },
  });

  if (!existing) {
    return { ok: false, error: `That ${w.subject} does not belong to this school.` };
  }

  const parsed = await parseSubjectForm(school.id, existing.level, formData, {
    update: true,
    keepTradeId: existing.tradeId,
  });
  if (!parsed.ok) return parsed.result;

  const subjectId = existing.id;
  const { name, code, maxMarks, periodsPerWeek, teacherId, tradeTeachers, tradeId, kind, credits } = parsed.fields;

  // Moving a marked module to another trade would take its marks out of the
  // results of the levels that took it.
  if (tradeId !== existing.tradeId && existing._count.markSheets > 0) {
    const message = `This ${w.subject} already has marks, so its trade cannot change.`;
    return { ok: false, error: message, fieldErrors: { tradeId: [message] } };
  }

  const teacher = await resolveTeacher(
    school.id,
    teacherId,
    await currentTeacherId(subjectId, school.id),
  );
  if (!teacher.ok) return teacher.result;

  const tradeProblem = await tradeTeachersProblem(school.id, tradeTeachers, teacher.academicYearId, subjectId);
  if (tradeProblem) return tradeProblem;

  try {
    const { count } = await prisma.$transaction(async (tx) => {
      const updated = await tx.subject.updateMany({
        where: { id: subjectId, schoolId: school.id },
        data: {
          name,
          code,
          maxMarks,
          periodsPerWeek,
          tradeId,
          tradeSchoolId: tradeId ? school.id : null,
          kind,
          credits,
        },
      });

      if (updated.count === 1 && teacher.academicYearId) {
        const where = { schoolId: school.id, subjectId, academicYearId: teacher.academicYearId };
        await setSubjectTeacher(tx, { ...where, tradeId: null }, teacher.staffMemberId, access.user.id);

        if (tradeId) {
          // Now one trade's module: its teacher is the module's, so no trade
          // keeps one of its own.
          await tx.subjectTeacher.updateMany({
            where: { ...where, tradeId: { not: null }, isActive: true },
            data: { isActive: false, endedAt: new Date() },
          });
        }

        // A trade the form did not show (added since) is left as it is.
        for (const choice of tradeTeachers) {
          await setSubjectTeacher(
            tx,
            { ...where, tradeId: choice.tradeId },
            choice.staffMemberId,
            access.user.id,
          );
        }
      }

      return updated;
    }, TRANSACTION_OPTIONS);

    if (count === 0) {
      return { ok: false, error: `That ${w.subject} does not belong to this school.` };
    }
  } catch (error) {
    // Checked first: with no index named, `duplicateResult` would claim it.
    if (isUniqueViolation(error, "SubjectTeacher_one_current")) return teacherRace(school);
    const duplicate = duplicateResult(error, school);
    if (duplicate) return duplicate;
    throw error;
  }

  revalidateStudies(access.school.id);

  return { ok: true };
}

/**
 * Switches a subject off or back on. Never deletes: teaching posts refer to
 * it (RESTRICT), and an inactive subject simply stops being offered for new
 * posts.
 */
export async function toggleSubjectAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const gate = await managerAccess(schoolId);
  if (!gate.ok) return gate;

  const { access } = gate;
  const parsed = toggleSubjectSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return { ok: false, error: `That ${wordingFor(access.school).subject} could not be identified.` };
  }

  const { count } = await prisma.subject.updateMany({
    where: { id: parsed.data.subjectId, schoolId: access.school.id },
    data: { isActive: parsed.data.active },
  });

  if (count === 0) {
    return { ok: false, error: `That ${wordingFor(access.school).subject} does not belong to this school.` };
  }

  revalidateStudies(access.school.id);

  return { ok: true };
}

export type DeleteModuleResult =
  | { ok: true; moduleName: string; deleted: ModuleDeleteImpact }
  | {
      ok: false;
      error: string;
      /** Set when the person must confirm: what would be deleted. */
      confirm?: { moduleName: string; impact: ModuleDeleteImpact; impactKey: string };
    };

/**
 * Deletes a TVET module that has no marks (2026-12-16; `deleteModule`,
 * lib/module-delete.ts), with its empty mark sheets, teachers, teaching posts
 * and lessons. A module with marks is refused: switch it off instead. The
 * first call answers with the counts; the delete is made by a second call
 * carrying the module's name and those same counts. Same managers as
 * switching it off.
 */
export async function deleteModuleAction(
  schoolId: string,
  formData: FormData,
): Promise<DeleteModuleResult> {
  const gate = await managerAccess(schoolId);
  if (!gate.ok) return gate;

  const { access } = gate;

  // Modules only, as asked; a General Education subject is switched off.
  if (!wordingFor(access.school).isTvet) {
    return { ok: false, error: "Only a TVET school's modules can be deleted." };
  }

  const parsed = deleteModuleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: "That module could not be identified." };
  }

  const outcome = await deleteModule(prisma, {
    schoolId: access.school.id,
    subjectId: parsed.data.subjectId,
    confirmName: parsed.data.confirmName,
    confirmedImpact: parsed.data.confirmedImpact,
  });

  if (!outcome.ok) {
    if (outcome.reason === "not-found") {
      return { ok: false, error: "That module does not belong to this school." };
    }

    if (outcome.reason === "has-marks") {
      const what = [
        outcome.marks ? `${outcome.marks} ${outcome.marks === 1 ? "mark" : "marks"}` : null,
        outcome.reassessments
          ? `${outcome.reassessments} ${outcome.reassessments === 1 ? "re-assessment" : "re-assessments"}`
          : null,
      ]
        .filter(Boolean)
        .join(" and ");
      return {
        ok: false,
        error: `${outcome.moduleName} has ${what}, so it cannot be deleted. Switch it off instead.`,
      };
    }

    const typedSomething = Boolean(parsed.data.confirmName);

    return {
      ok: false,
      error: !typedSomething
        ? "Deleting a module cannot be undone. Check what will go, then confirm."
        : confirmsName(parsed.data.confirmName, outcome.moduleName)
          ? "What this deletes has changed since you looked. Check it again."
          : "Type the module's name exactly as shown to confirm.",
      confirm: {
        moduleName: outcome.moduleName,
        impact: outcome.impact,
        impactKey: moduleImpactKey(outcome.impact),
      },
    };
  }

  revalidateStudies(access.school.id);
  return { ok: true, moduleName: outcome.moduleName, deleted: outcome.deleted };
}
