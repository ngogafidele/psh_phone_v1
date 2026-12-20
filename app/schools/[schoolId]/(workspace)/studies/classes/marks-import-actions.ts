"use server";

import { revalidatePath } from "next/cache";

import { getFeatureAccess } from "@/lib/authz";
import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { parseMarksWorkbook, type ImportIssue } from "@/lib/excel/marks-import";
import { readWorkbook } from "@/lib/excel/read";
import { Prisma } from "@/lib/generated/prisma/client";
import { DEFAULT_CAT_PERCENT, TVET_KIND_LABEL, type AssessmentKindName } from "@/lib/marks";
import { fitsScheme, openSheet, upsertScores, WrongScheme, type ScoredCell } from "@/lib/marks-write";
import { isUniqueViolation } from "@/lib/prisma-errors";
import {
  findMarksClass,
  getMarkSheet,
  listClassTerms,
  marksAccess,
  mayEnter,
  newSheetScheme,
  termRoster,
} from "@/lib/queries/marks";
import { wordingFor } from "@/lib/wording";

/**
 * A subject's marks for a class and term from an Excel file (2026-12-10), in
 * two steps, as the student import does:
 *
 *   preview — read the file, check every row, say what it would change
 *   commit  — do it all again from the uploaded file, and write only if
 *             every row passes
 *
 * The commit trusts nothing the preview returned. Who may upload is who may
 * mark the subject on the grid (`marksAccess`): its teachers in the class, the
 * Director of Studies, administrators and System Monitors. The class, term
 * and subject in the form are requests, each looked up inside the school the
 * server resolved. An empty cell changes nothing; a new "Title /max" column
 * adds an assessment, as the Add assessment button would.
 */

export type MarksImportPreview =
  | {
      ok: true;
      sheetName: string;
      /** Students the file names, of the class's list for the term. */
      students: number;
      rosterSize: number;
      filled: { title: string; maxScore: number }[];
      newAssessments: { title: string; kind: string; maxScore: number }[];
      added: number;
      changed: number;
      unchanged: number;
      /** Capped; `errorCount` is the full count. Any one stops the upload. */
      errors: ImportIssue[];
      errorCount: number;
      ignoredHeaders: string[];
    }
  | { ok: false; error: string };

export type MarksImportCommit =
  | { ok: true; created: number; added: number; changed: number }
  | { ok: false; error: string };

const GENERIC_DENIAL = "You do not have access to this school.";
const ISSUE_LIMIT = 100;

function field(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function kindLabel(kind: AssessmentKindName) {
  if (kind === "CAT") return "CAT";
  if (kind === "EXAM") return "Exam";
  return TVET_KIND_LABEL[kind];
}

async function checkFile(schoolId: string, formData: FormData) {
  const access = await getFeatureAccess(schoolId, "studies");
  if (!access) return { ok: false as const, error: GENERIC_DENIAL };

  const school = access.school;
  const w = wordingFor(school);
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false as const, error: "Choose an Excel file to upload." };

  const physicalClass = await findMarksClass(school.id, field(formData, "classId"));
  if (!physicalClass) return { ok: false as const, error: `That ${w.class} was not found.` };

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const term = terms.find((each) => each.id === field(formData, "termId"));
  if (!term) return { ok: false as const, error: `That term is not in this ${w.class}'s academic year.` };

  const view = await getMarkSheet(school.id, physicalClass, field(formData, "subjectId"), term.id);
  if (!view) return { ok: false as const, error: `That ${w.subject} is not taught in this ${w.class}.` };

  if (!mayEnter(await marksAccess(access, physicalClass), view.subject.id)) {
    return { ok: false as const, error: `You can only enter marks for the ${w.subjects} you teach in this ${w.class}.` };
  }

  const read = await readWorkbook(new Uint8Array(await file.arrayBuffer()));
  if (!read.ok) return read;

  const roster = await termRoster(school.id, physicalClass.id, term);
  const scheme = view.sheet?.scheme ?? newSheetScheme(physicalClass);
  const parsed = parseMarksWorkbook(read.workbook, {
    scheme,
    moduleKind: view.subject.kind,
    weights: view.sheet ?? { maxMarks: view.subject.maxMarks, catPercent: DEFAULT_CAT_PERCENT, scheme },
    tests: view.sheet?.tests ?? [],
    roster,
  });
  if (!parsed.ok) return parsed;

  const issues = [...parsed.issues];
  if (parsed.newAssessments.length > 0 && !view.subject.isActive) {
    // Row 0: the file as a whole.
    issues.unshift({ row: 0, messages: [`This ${w.subject} is switched off; switch it back on to add assessments.`] });
  }

  const scores = view.sheet?.scores ?? {};
  let added = 0;
  let changed = 0;
  let unchanged = 0;
  for (const cell of parsed.cells) {
    const before = cell.target.startsWith("new:") ? undefined : scores[`${cell.target}:${cell.studentId}`];
    if (before === undefined) added += 1;
    else if (before === cell.score) unchanged += 1;
    else changed += 1;
  }

  return {
    ok: true as const,
    access,
    physicalClass,
    term,
    subject: view.subject,
    parsed,
    issues,
    rosterSize: roster.length,
    counts: { added, changed, unchanged },
  };
}

export async function previewMarksImportAction(schoolId: string, formData: FormData): Promise<MarksImportPreview> {
  const checked = await checkFile(schoolId, formData);
  if (!checked.ok) return checked;

  const { parsed, issues, counts } = checked;
  return {
    ok: true,
    sheetName: parsed.sheetName,
    students: parsed.students,
    rosterSize: checked.rosterSize,
    filled: parsed.filled.map((test) => ({ title: test.title, maxScore: test.maxScore })),
    newAssessments: parsed.newAssessments.map((test) => ({ title: test.title, kind: kindLabel(test.kind), maxScore: test.maxScore })),
    ...counts,
    errors: issues.slice(0, ISSUE_LIMIT),
    errorCount: issues.length,
    ignoredHeaders: parsed.ignoredHeaders,
  };
}

/** Thrown inside the transaction to roll it back with a message for the user. */
class Refused extends Error {}

export async function commitMarksImportAction(schoolId: string, formData: FormData): Promise<MarksImportCommit> {
  const checked = await checkFile(schoolId, formData);
  if (!checked.ok) return checked;

  const { access, physicalClass, term, subject, parsed, issues, counts } = checked;
  if (issues.length > 0) {
    return { ok: false, error: `${issues.length} ${issues.length === 1 ? "row needs" : "rows need"} correcting before anything is saved.` };
  }
  if (parsed.cells.length === 0) return { ok: false, error: "The file has no marks to save." };

  const school = access.school;
  const userId = access.user.id;

  try {
    await prisma.$transaction(async (tx) => {
      const ids = new Map<string, string>();
      const maxById = new Map<string, number>();

      if (parsed.newAssessments.length > 0) {
        const sheet = await openSheet(tx, { schoolId: school.id, physicalClass, subject, termId: term.id, userId });
        for (const [index, test] of parsed.newAssessments.entries()) {
          if (!fitsScheme(test.kind, sheet.scheme)) throw new WrongScheme(sheet.scheme);
          const created = await tx.assessment.create({
            data: {
              schoolId: school.id,
              sheetId: sheet.id,
              scheme: sheet.scheme,
              kind: test.kind,
              title: test.title,
              maxScore: test.maxScore,
              createdById: userId,
            },
            select: { id: true },
          });
          ids.set(`new:${index}`, created.id);
          maxById.set(created.id, test.maxScore);
        }
      }

      const scored: ScoredCell[] = parsed.cells.map((cell) => ({
        assessmentId: ids.get(cell.target) ?? cell.target,
        studentId: cell.studentId,
        score: cell.score,
      }));

      // The sheet's tests and their maximums as they are now, inside the
      // transaction: one changed since the file was checked stops it.
      const existing = [...new Set(scored.map((cell) => cell.assessmentId))].filter((id) => !maxById.has(id));
      const now = await tx.assessment.findMany({
        where: { id: { in: existing }, schoolId: school.id, sheet: { classId: physicalClass.id, subjectId: subject.id, termId: term.id } },
        select: { id: true, maxScore: true },
      });
      for (const test of now) maxById.set(test.id, test.maxScore);
      if (scored.some((cell) => cell.score > (maxById.get(cell.assessmentId) ?? -1))) {
        throw new Refused("The mark sheet changed while you were working. Upload the file again.");
      }

      await upsertScores(tx, school.id, userId, scored);
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    if (error instanceof Refused) return { ok: false, error: error.message };
    if (error instanceof WrongScheme) {
      return { ok: false, error: "The mark sheet changed while you were working. Upload the file again." };
    }
    if (isUniqueViolation(error, "Assessment_one_exam")) {
      return { ok: false, error: "This sheet already has an exam. Upload the file again to see it." };
    }
    if (isUniqueViolation(error, "Assessment_sheetId_title_key")) {
      return { ok: false, error: "An assessment with one of those names was just added. Upload the file again." };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return { ok: false, error: "The mark sheet changed while you were working. Upload the file again." };
    }
    throw error;
  }

  revalidatePath(`/schools/${school.id}/studies/classes/${physicalClass.id}`, "layout");
  return { ok: true, created: parsed.newAssessments.length, added: counts.added, changed: counts.changed };
}
