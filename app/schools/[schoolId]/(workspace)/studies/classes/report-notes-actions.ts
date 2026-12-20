"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";

import { getFeatureAccess } from "@/lib/authz";
import { wordingFor, type Wording } from "@/lib/wording";
import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { findMarksClass, isTvetClass, listClassTerms, termRoster } from "@/lib/queries/marks";
import { yearRoster } from "@/lib/queries/report-cards";
import { reportNotesAccess } from "@/lib/queries/report-notes";
import {
  cleanNote,
  DELIBERATIONS,
  NOTE_MAX_LENGTH,
  type DecisionName,
  type DeliberationName,
} from "@/lib/report-cards";
import { saveReportNotesSchema, type SaveReportNotesInput } from "@/lib/schemas/report-notes";

/**
 * Saves what a class's report cards say in words (stage 2, 2026-11-04): for a
 * term, each student's class teacher's remark and head teacher's comment; for
 * the year, the decision and the head teacher's comment.
 *
 * Who may write which is `reportNotesAccess`. Every id from the page is looked
 * up inside the school `getFeatureAccess` resolved: the class, the term (of the
 * class's own year) and each student (on the term's roster, or for the year
 * on any term's). Only the fields sent are changed; an empty one is cleared,
 * and the card prints a ruled line for it again.
 *
 * A TVET level's year decision is one of RTB's deliberations (TVET Studies
 * stage 2, 2026-12-09), stored in its own column; Promoted / Not promoted is
 * refused there, and a deliberation anywhere else. Choosing one clears the
 * other, so a note never holds both (a database CHECK too).
 */

export type SaveReportNotesResult =
  | { ok: true; saved: number }
  | { ok: false; error: string; cellErrors?: Record<string, string> };

const GENERIC_DENIAL = "You do not have access to this school.";
function changed(w: Wording) {
  return `The ${w.class} changed while you were working. Reload the page and try again.`;
}

type Field = "classTeacherRemark" | "headTeacherComment" | "decision";

export async function saveReportNotesAction(
  schoolId: string,
  input: SaveReportNotesInput,
): Promise<SaveReportNotesResult> {
  const access = await getFeatureAccess(schoolId, "studies");
  if (!access) return { ok: false, error: GENERIC_DENIAL };

  const parsed = saveReportNotesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Those remarks could not be read. Reload the page and try again." };

  const school = access.school;
  const w = wordingFor(school);
  const physicalClass = await findMarksClass(school.id, parsed.data.classId);
  if (!physicalClass) return { ok: false, error: `That ${w.class} was not found.` };

  const permission = await reportNotesAccess(access, physicalClass);
  if (!permission.classTeacher && !permission.headTeacher) {
    return { ok: false, error: `Only the ${w.classTeacher}, the ${w.headTeacher} and the Director of Studies write remarks.` };
  }

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const annual = parsed.data.period === "annual";
  const term = annual ? null : terms.find((candidate) => candidate.id === parsed.data.period);
  if (!annual && !term) return { ok: false, error: changed(w) };

  const tvet = isTvetClass(physicalClass);
  const choices: readonly string[] = tvet ? DELIBERATIONS : ["PROMOTED", "NOT_PROMOTED"];

  const roster = annual
    ? await yearRoster(school.id, physicalClass.id, terms)
    : await termRoster(school.id, physicalClass.id, term!);
  const onRoster = new Set(roster.map((student) => student.id));

  // Which fields this period has, and who may write each.
  const allowed: Record<Field, boolean> = annual
    ? { classTeacherRemark: false, headTeacherComment: permission.headTeacher, decision: permission.headTeacher }
    : { classTeacherRemark: permission.classTeacher, headTeacherComment: permission.headTeacher, decision: false };

  const cellErrors: Record<string, string> = {};
  const changes: { studentId: string; data: Partial<Record<Field, string | null>> }[] = [];
  const seen = new Set<string>();

  for (const row of parsed.data.rows) {
    if (!onRoster.has(row.studentId)) return { ok: false, error: changed(w) };
    if (seen.has(row.studentId)) continue;
    seen.add(row.studentId);

    const data: Partial<Record<Field, string | null>> = {};
    for (const field of ["classTeacherRemark", "headTeacherComment", "decision"] as const) {
      const value = row[field];
      if (value === undefined) continue;
      if (!allowed[field]) {
        return {
          ok: false,
          error:
            field === "classTeacherRemark"
              ? `Only the ${w.class}'s ${w.classTeacher}, the ${w.headTeacher} and the Director of Studies write its remarks.`
              : `Only the ${w.headTeacher}, the Director of Studies and administrators write that.`,
        };
      }

      if (field === "decision") {
        if (value !== "" && !choices.includes(value)) {
          return { ok: false, error: "Choose one of the decisions listed. Reload the page and try again." };
        }
        data.decision = value === "" ? null : value;
        continue;
      }

      const text = cleanNote(value);
      if (text !== null && text.length > NOTE_MAX_LENGTH) {
        cellErrors[`${row.studentId}:${field}`] = `At most ${NOTE_MAX_LENGTH} characters (${text.length} now).`;
        continue;
      }
      data[field] = text;
    }

    if (Object.keys(data).length > 0) changes.push({ studentId: row.studentId, data });
  }

  const errorCount = Object.keys(cellErrors).length;
  if (errorCount > 0) {
    return {
      ok: false,
      error: `${errorCount} ${errorCount === 1 ? "remark is" : "remarks are"} too long; nothing was saved.`,
      cellErrors,
    };
  }
  if (changes.length === 0) return { ok: false, error: "Nothing changed." };

  const userId = access.user.id;

  const studentIds = changes.map((change) => change.studentId);

  await prisma.$transaction(async (tx) => {
    // Merge the changed fields into what is there, then write each student's
    // note whole in one statement (the pooled database makes a round trip per
    // student slow). A note left with nothing in it is removed: the card
    // prints ruled lines for it again.
    if (annual) {
      const existing = new Map(
        (
          await tx.yearReportNote.findMany({
            where: { schoolId: school.id, classId: physicalClass.id, studentId: { in: studentIds } },
            select: { studentId: true, decision: true, deliberation: true, headTeacherComment: true },
          })
        ).map((row) => [row.studentId, row]),
      );
      const merged = changes.map(({ studentId, data }) => {
        const before = existing.get(studentId);
        const chosen = data.decision !== undefined;
        return {
          studentId,
          // A TVET level writes the deliberation and clears any old decision.
          decision: chosen
            ? tvet
              ? null
              : (data.decision as DecisionName | null)
            : (before?.decision ?? null),
          deliberation: chosen
            ? tvet
              ? (data.decision as DeliberationName | null)
              : null
            : (before?.deliberation ?? null),
          headTeacherComment:
            data.headTeacherComment !== undefined ? data.headTeacherComment : (before?.headTeacherComment ?? null),
        };
      });
      const kept = merged.filter(
        (note) => note.decision !== null || note.deliberation !== null || note.headTeacherComment !== null,
      );
      const emptied = merged.filter((note) => !kept.includes(note)).map((note) => note.studentId);

      if (kept.length > 0) {
        const values = Prisma.join(
          kept.map(
            (note) =>
              Prisma.sql`(${randomUUID()}, ${school.id}, ${physicalClass.id}, ${note.studentId}, ${note.decision}::"PromotionDecision", ${note.deliberation}::"TvetDeliberation", ${note.headTeacherComment}, ${userId}, now(), now())`,
          ),
        );
        await tx.$executeRaw`
          INSERT INTO "YearReportNote" ("id", "schoolId", "classId", "studentId", "decision", "deliberation", "headTeacherComment", "updatedById", "createdAt", "updatedAt")
          VALUES ${values}
          ON CONFLICT ("classId", "studentId") DO UPDATE
            SET "decision" = EXCLUDED."decision", "deliberation" = EXCLUDED."deliberation",
                "headTeacherComment" = EXCLUDED."headTeacherComment",
                "updatedById" = EXCLUDED."updatedById", "updatedAt" = now()`;
      }
      if (emptied.length > 0) {
        await tx.yearReportNote.deleteMany({
          where: { schoolId: school.id, classId: physicalClass.id, studentId: { in: emptied } },
        });
      }
    } else {
      const termId = term!.id;
      const existing = new Map(
        (
          await tx.termReportNote.findMany({
            where: { schoolId: school.id, classId: physicalClass.id, termId, studentId: { in: studentIds } },
            select: { studentId: true, classTeacherRemark: true, headTeacherComment: true },
          })
        ).map((row) => [row.studentId, row]),
      );
      const merged = changes.map(({ studentId, data }) => {
        const before = existing.get(studentId);
        return {
          studentId,
          classTeacherRemark:
            data.classTeacherRemark !== undefined ? data.classTeacherRemark : (before?.classTeacherRemark ?? null),
          headTeacherComment:
            data.headTeacherComment !== undefined ? data.headTeacherComment : (before?.headTeacherComment ?? null),
        };
      });
      const kept = merged.filter((note) => note.classTeacherRemark !== null || note.headTeacherComment !== null);
      const emptied = merged.filter((note) => !kept.includes(note)).map((note) => note.studentId);

      if (kept.length > 0) {
        const values = Prisma.join(
          kept.map(
            (note) =>
              Prisma.sql`(${randomUUID()}, ${school.id}, ${physicalClass.id}, ${termId}, ${note.studentId}, ${note.classTeacherRemark}, ${note.headTeacherComment}, ${userId}, now(), now())`,
          ),
        );
        await tx.$executeRaw`
          INSERT INTO "TermReportNote" ("id", "schoolId", "classId", "termId", "studentId", "classTeacherRemark", "headTeacherComment", "updatedById", "createdAt", "updatedAt")
          VALUES ${values}
          ON CONFLICT ("classId", "termId", "studentId") DO UPDATE
            SET "classTeacherRemark" = EXCLUDED."classTeacherRemark", "headTeacherComment" = EXCLUDED."headTeacherComment",
                "updatedById" = EXCLUDED."updatedById", "updatedAt" = now()`;
      }
      if (emptied.length > 0) {
        await tx.termReportNote.deleteMany({
          where: { schoolId: school.id, classId: physicalClass.id, termId, studentId: { in: emptied } },
        });
      }
    }
  }, TRANSACTION_OPTIONS);

  revalidatePath(`/schools/${school.id}/studies/classes/${physicalClass.id}`, "layout");
  return { ok: true, saved: changes.length };
}
