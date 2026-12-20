"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";

import { getFeatureAccess, type SchoolAccess } from "@/lib/authz";
import { wordingFor, type Wording } from "@/lib/wording";
import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { classModulesWhere } from "@/lib/modules";
import { nextTestTitle, parseScore, tvetKindsFor } from "@/lib/marks";
import { fitsScheme, openSheet, upsertScores, WrongScheme } from "@/lib/marks-write";
import { isUniqueViolation } from "@/lib/prisma-errors";
import {
  findMarksClass,
  marksAccess,
  mayEnter,
  termRoster,
  type MarksClass,
} from "@/lib/queries/marks";
import {
  createAssessmentSchema,
  deleteAssessmentSchema,
  saveMarksSchema,
  updateAssessmentSchema,
  type SaveMarksInput,
} from "@/lib/schemas/marks";

/**
 * Mutations for marks (Studies, 2026-10-26): a mark sheet's tests, and the
 * marks on them.
 *
 * Administrators, System Monitors and the Director of Studies may mark every
 * subject; other staff only the subjects they teach in the class
 * (`marksAccess`). Every id from the form is looked up inside the school
 * `getFeatureAccess` resolved: the class, its term (of the class's own year),
 * the subject (at the class's level), the sheet, each test and each student
 * (on the term's roster). Scores are checked against the test's maximum read
 * from the database.
 */

export type ActionResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

export type SaveMarksResult =
  | { ok: true; saved: number }
  | { ok: false; error: string; cellErrors?: Record<string, string> };

const GENERIC_DENIAL = "You do not have access to this school.";
function notYours(w: Wording) {
  return `You can only enter marks for the ${w.subjects} you teach in this ${w.class}.`;
}

function fieldErrorsOf(error: z.ZodError<unknown>) {
  return error.flatten().fieldErrors as Record<string, string[]>;
}

function revalidateClass(schoolId: string, classId: string) {
  revalidatePath(`/schools/${schoolId}/studies/classes/${classId}`, "layout");
}

/** The sheet with its class, if it is this school's. */
async function findSheet(schoolId: string, sheetId: string) {
  return prisma.markSheet.findFirst({
    where: { id: sheetId, schoolId },
    select: {
      id: true,
      classId: true,
      subjectId: true,
      term: { select: { id: true, startDate: true, endDate: true } },
    },
  });
}

/** May this user mark this subject in this class? */
async function mayMark(access: SchoolAccess, physicalClass: MarksClass, subjectId: string) {
  return mayEnter(await marksAccess(access, physicalClass), subjectId);
}

/** The test, its sheet and class, if it is this school's. */
async function findTest(schoolId: string, assessmentId: string) {
  return prisma.assessment.findFirst({
    where: { id: assessmentId, schoolId },
    select: {
      id: true,
      kind: true,
      title: true,
      sheet: { select: { id: true, classId: true, subjectId: true } },
      _count: { select: { marks: true } },
    },
  });
}

function duplicateTestResult(error: unknown, w: Wording): ActionResult | null {
  if (isUniqueViolation(error, "Assessment_one_exam")) {
    return { ok: false, error: `This ${w.subject} already has an exam this term.` };
  }

  if (isUniqueViolation(error, "Assessment_sheetId_title_key")) {
    return {
      ok: false,
      error: "Another test on this sheet has that name.",
      fieldErrors: { title: ["Another test on this sheet has that name."] },
    };
  }

  return null;
}


/**
 * Adds a test to a class's subject for a term: a CAT or the exam, or at a
 * TVET level a formative, integrated or comprehensive assessment
 * (2026-12-09). The sheet is opened with it if this is its first test,
 * copying the subject's maximum and the CAT share as they are now, and
 * taking the class's scheme, which it keeps: a sheet opened with CATs stays a
 * CAT/exam sheet. The database refuses a kind outside the sheet's scheme.
 */
export async function createAssessmentAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "studies");
  if (!access) return { ok: false, error: GENERIC_DENIAL };

  const parsed = createAssessmentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
  }

  const school = access.school;
  const w = wordingFor(school);
  const { classId, subjectId, termId, kind, title, maxScore } = parsed.data;

  const physicalClass = await findMarksClass(school.id, classId);
  if (!physicalClass) return { ok: false, error: `That ${w.class} was not found.` };

  const [term, subject] = await Promise.all([
    prisma.term.findFirst({
      where: { id: termId, schoolId: school.id, academicYearId: physicalClass.academicYearId },
      select: { id: true },
    }),
    prisma.subject.findFirst({
      where: { id: subjectId, ...classModulesWhere(school.id, physicalClass) },
      select: { id: true, maxMarks: true, isActive: true, kind: true },
    }),
  ]);

  if (!term) return { ok: false, error: `That term is not in this ${w.class}'s academic year.` };
  if (!subject) return { ok: false, error: `That ${w.subject} is not taught in this ${w.class}.` };
  if (!subject.isActive) return { ok: false, error: `That ${w.subject} is switched off; switch it back on to add tests.` };
  // Integrated assessment is for specific modules only (2026-12-10).
  if (kind === "INTEGRATED" && !tvetKindsFor(subject.kind).includes("INTEGRATED")) {
    return { ok: false, error: "Integrated assessments are for specific modules only." };
  }
  if (!(await mayMark(access, physicalClass, subject.id))) return { ok: false, error: notYours(w) };

  try {
    await prisma.$transaction(async (tx) => {
      const sheet = await openSheet(tx, { schoolId: school.id, physicalClass, subject, termId: term.id, userId: access.user.id });

      if (!fitsScheme(kind, sheet.scheme)) throw new WrongScheme(sheet.scheme);

      await tx.assessment.create({
        data: {
          schoolId: school.id,
          sheetId: sheet.id,
          scheme: sheet.scheme,
          kind,
          title: title ?? nextTestTitle(kind, sheet.assessments.map((test) => test.title)),
          maxScore,
          createdById: access.user.id,
        },
      });
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    if (error instanceof WrongScheme) {
      return {
        ok: false,
        error:
          error.scheme === "TVET"
            ? "This term's sheet is marked with formative, integrated and comprehensive assessments."
            : "This term's sheet was opened with CATs and an exam, so it keeps them.",
      };
    }
    const duplicate = duplicateTestResult(error, w);
    if (duplicate) return duplicate;
    throw error;
  }

  revalidateClass(school.id, physicalClass.id);
  return { ok: true };
}

/** Renames a test or changes what it is out of, never below a mark already given. */
export async function updateAssessmentAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "studies");
  if (!access) return { ok: false, error: GENERIC_DENIAL };

  const parsed = updateAssessmentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
  }

  const school = access.school;
  const w = wordingFor(school);
  const test = await findTest(school.id, parsed.data.assessmentId);
  if (!test) return { ok: false, error: "That test was not found." };

  const physicalClass = await findMarksClass(school.id, test.sheet.classId);
  if (!physicalClass || !(await mayMark(access, physicalClass, test.sheet.subjectId))) {
    return { ok: false, error: notYours(w) };
  }

  const highest = await prisma.mark.aggregate({
    where: { schoolId: school.id, assessmentId: test.id },
    _max: { score: true },
  });
  const top = highest._max.score;

  if (top !== null && parsed.data.maxScore < top) {
    const message = `A student already has ${top} on this test, so it must be out of at least ${top}.`;
    return { ok: false, error: message, fieldErrors: { maxScore: [message] } };
  }

  try {
    await prisma.assessment.updateMany({
      where: { id: test.id, schoolId: school.id },
      data: { title: parsed.data.title, maxScore: parsed.data.maxScore },
    });
  } catch (error) {
    const duplicate = duplicateTestResult(error, w);
    if (duplicate) return duplicate;
    throw error;
  }

  revalidateClass(school.id, physicalClass.id);
  return { ok: true };
}

/** Deletes a test given by mistake, with its marks (the dialog says how many). */
export async function deleteAssessmentAction(
  schoolId: string,
  formData: FormData,
): Promise<ActionResult> {
  const access = await getFeatureAccess(schoolId, "studies");
  if (!access) return { ok: false, error: GENERIC_DENIAL };

  const parsed = deleteAssessmentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: "That test could not be identified." };

  const school = access.school;
  const w = wordingFor(school);
  const test = await findTest(school.id, parsed.data.assessmentId);
  if (!test) return { ok: false, error: "That test was not found." };

  const physicalClass = await findMarksClass(school.id, test.sheet.classId);
  if (!physicalClass || !(await mayMark(access, physicalClass, test.sheet.subjectId))) {
    return { ok: false, error: notYours(w) };
  }

  // Its marks go with it (ON DELETE CASCADE).
  await prisma.assessment.deleteMany({ where: { id: test.id, schoolId: school.id } });

  revalidateClass(school.id, physicalClass.id);
  return { ok: true };
}

/**
 * Saves the cells of a sheet's grid that changed. Every cell is checked
 * first (its test on this sheet, its student on the term's roster, its score
 * a whole number up to the test's maximum), and nothing is written unless
 * all pass. Then two statements, however many cells: one upsert for the
 * scores (recording who entered a new mark, and who changed one) and one
 * delete for the cleared cells. The database's round trips are slow, so a
 * statement per cell is not an option.
 */
export async function saveMarksAction(
  schoolId: string,
  input: SaveMarksInput,
): Promise<SaveMarksResult> {
  const access = await getFeatureAccess(schoolId, "studies");
  if (!access) return { ok: false, error: GENERIC_DENIAL };

  const parsed = saveMarksSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Those marks could not be read. Reload the page and try again." };

  const school = access.school;
  const w = wordingFor(school);
  const sheet = await findSheet(school.id, parsed.data.sheetId);
  if (!sheet) return { ok: false, error: "That mark sheet was not found." };

  const physicalClass = await findMarksClass(school.id, sheet.classId);
  if (!physicalClass || !(await mayMark(access, physicalClass, sheet.subjectId))) {
    return { ok: false, error: notYours(w) };
  }

  const [tests, roster] = await Promise.all([
    prisma.assessment.findMany({
      where: { schoolId: school.id, sheetId: sheet.id },
      select: { id: true, maxScore: true },
    }),
    termRoster(school.id, physicalClass.id, sheet.term),
  ]);
  const maxById = new Map(tests.map((test) => [test.id, test.maxScore]));
  const onRoster = new Set(roster.map((student) => student.id));

  const cellErrors: Record<string, string> = {};
  const scored: { assessmentId: string; studentId: string; score: number }[] = [];
  const cleared: { assessmentId: string; studentId: string }[] = [];
  const seen = new Set<string>();

  for (const entry of parsed.data.entries) {
    const key = `${entry.assessmentId}:${entry.studentId}`;
    const max = maxById.get(entry.assessmentId);

    if (max === undefined || !onRoster.has(entry.studentId)) {
      return { ok: false, error: "The sheet changed while you were working. Reload the page and enter those marks again." };
    }
    if (seen.has(key)) continue;
    seen.add(key);

    const result = parseScore(entry.score, max);
    if (!result.ok) {
      cellErrors[key] = result.error;
    } else if (result.score === null) {
      cleared.push({ assessmentId: entry.assessmentId, studentId: entry.studentId });
    } else {
      scored.push({ assessmentId: entry.assessmentId, studentId: entry.studentId, score: result.score });
    }
  }

  if (Object.keys(cellErrors).length > 0) {
    const count = Object.keys(cellErrors).length;
    return {
      ok: false,
      error: `${count} ${count === 1 ? "mark needs" : "marks need"} correcting before anything is saved.`,
      cellErrors,
    };
  }

  const userId = access.user.id;

  await prisma.$transaction(async (tx) => {
    await upsertScores(tx, school.id, userId, scored);

    if (cleared.length > 0) {
      await tx.mark.deleteMany({
        where: {
          schoolId: school.id,
          OR: cleared.map((cell) => ({ assessmentId: cell.assessmentId, studentId: cell.studentId })),
        },
      });
    }
  }, TRANSACTION_OPTIONS);

  revalidateClass(school.id, physicalClass.id);
  return { ok: true, saved: scored.length + cleared.length };
}
