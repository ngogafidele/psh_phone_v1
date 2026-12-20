"use server";

import { revalidatePath } from "next/cache";

import { getFeatureAccess } from "@/lib/authz";
import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { SchoolCategory } from "@/lib/generated/prisma/enums";
import { parsePercent } from "@/lib/marks";
import { classModulesWhere } from "@/lib/modules";
import { getAcademicContext } from "@/lib/queries/academic";
import { findMarksClass, isTvetClass, listClassTerms, marksAccess, mayEnter } from "@/lib/queries/marks";
import { canManageStudies } from "@/lib/queries/staff";
import { getClassYear } from "@/lib/queries/tvet";
import { passLinesSchema, saveReassessmentsSchema } from "@/lib/schemas/marks";

/**
 * TVET marks that are stored rather than worked out (2026-12-09): a school's
 * pass lines for the current year, and learners' re-assessments.
 */

export type TvetActionResult =
  | { ok: true; saved?: number }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]>; cellErrors?: Record<string, string> };

const GENERIC_DENIAL = "You do not have access to this school.";

/**
 * Sets the current academic year's pass lines. Administrators, monitors and
 * the DOS (`canManageStudies`), TVET schools only. An earlier year is never
 * changed, so its decisions stand.
 */
export async function savePassLinesAction(schoolId: string, formData: FormData): Promise<TvetActionResult> {
  const access = await getFeatureAccess(schoolId, "studies");
  if (!access) return { ok: false, error: GENERIC_DENIAL };

  const { school } = access;
  if (school.category !== SchoolCategory.TVET) return { ok: false, error: "Only a TVET school has pass lines." };
  if (!(await canManageStudies(access))) {
    return { ok: false, error: "Only a school administrator or the Director of Studies can change the pass lines." };
  }

  const parsed = passLinesSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const { academicYear } = await getAcademicContext(school.id);
  if (!academicYear) return { ok: false, error: "This school has no academic year yet." };

  const data = {
    complementaryPercent: parsed.data.complementary,
    generalPercent: parsed.data.general,
    specificPercent: parsed.data.specific,
    updatedById: access.user.id,
  };
  await prisma.tvetPassLine.upsert({
    where: { academicYearId: academicYear.id },
    create: { schoolId: school.id, academicYearId: academicYear.id, ...data },
    update: data,
  });

  revalidatePath(`/schools/${school.id}/studies`, "layout");
  return { ok: true };
}

/**
 * Saves re-assessments for one module of a TVET level: by whoever may enter
 * that module's marks. Each is a whole percentage, accepted only for a
 * learner in the level this year whose annual % in the module is below its
 * pass line; blank clears one. Audited: who entered it first, who last.
 */
export async function saveReassessmentsAction(schoolId: string, input: unknown): Promise<TvetActionResult> {
  const access = await getFeatureAccess(schoolId, "studies");
  if (!access) return { ok: false, error: GENERIC_DENIAL };

  const parsed = saveReassessmentsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Nothing to save." };

  const { school } = access;
  const { classId, subjectId, entries } = parsed.data;

  const physicalClass = await findMarksClass(school.id, classId);
  if (!physicalClass || !isTvetClass(physicalClass)) return { ok: false, error: "That level was not found." };

  const subject = await prisma.subject.findFirst({
    where: { id: subjectId, ...classModulesWhere(school.id, physicalClass) },
    select: { id: true },
  });
  if (!subject) return { ok: false, error: "That module is not taught in this level." };

  if (!mayEnter(await marksAccess(access, physicalClass), subject.id)) {
    return { ok: false, error: "You can only enter re-assessments for the modules you teach in this level." };
  }

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const year = await getClassYear(school.id, physicalClass, terms);
  const cells = new Map(year.rows.map((row) => [row.student.id, row.cells[subject.id]]));

  const cellErrors: Record<string, string> = {};
  const writes: { studentId: string; percent: number | null }[] = [];
  for (const entry of entries) {
    const value = parsePercent(entry.percent);
    if (!value.ok) {
      cellErrors[entry.studentId] = value.error;
      continue;
    }
    if (!cells.has(entry.studentId)) {
      cellErrors[entry.studentId] = "Not in this level this year";
      continue;
    }
    if (value.percent !== null && !cells.get(entry.studentId)?.mayReassess) {
      cellErrors[entry.studentId] = "Only below the pass line";
      continue;
    }
    writes.push({ studentId: entry.studentId, percent: value.percent });
  }

  if (Object.keys(cellErrors).length > 0) {
    return { ok: false, error: "Some re-assessments could not be saved.", cellErrors };
  }

  await prisma.$transaction(async (tx) => {
    for (const { studentId, percent } of writes) {
      const where = { classId_subjectId_studentId: { classId: physicalClass.id, subjectId: subject.id, studentId } };
      if (percent === null) {
        await tx.moduleReassessment.deleteMany({
          where: { schoolId: school.id, classId: physicalClass.id, subjectId: subject.id, studentId },
        });
      } else {
        await tx.moduleReassessment.upsert({
          where,
          create: {
            schoolId: school.id,
            classId: physicalClass.id,
            subjectId: subject.id,
            studentId,
            percent,
            recordedById: access.user.id,
            updatedById: access.user.id,
          },
          update: { percent, updatedById: access.user.id },
        });
      }
    }
  }, TRANSACTION_OPTIONS);

  revalidatePath(`/schools/${school.id}/studies/classes/${physicalClass.id}`, "layout");
  return { ok: true, saved: writes.length };
}
