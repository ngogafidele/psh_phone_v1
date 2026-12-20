import { randomUUID } from "node:crypto";

import { Prisma } from "@/lib/generated/prisma/client";
import { DEFAULT_CAT_PERCENT, type SchemeName } from "@/lib/marks";
import { newSheetScheme, type MarksClass } from "@/lib/queries/marks";

/**
 * Writing marks, shared by the grid, the Add assessment button and the Excel
 * upload (2026-12-10), so a mark arrives the same way whichever way it came.
 * Callers have authorized the user and checked every id inside the school.
 */

type Tx = Prisma.TransactionClient;

export type ScoredCell = { assessmentId: string; studentId: string; score: number };

/**
 * Opens a class's subject sheet for a term with its first test, copying the
 * subject's maximum and the CAT share as they are now and taking the class's
 * scheme, which it keeps. An open sheet is returned as it is.
 */
export async function openSheet(
  tx: Tx,
  input: { schoolId: string; physicalClass: MarksClass; subject: { id: string; maxMarks: number }; termId: string; userId: string },
) {
  return tx.markSheet.upsert({
    where: {
      classId_subjectId_termId: { classId: input.physicalClass.id, subjectId: input.subject.id, termId: input.termId },
    },
    create: {
      schoolId: input.schoolId,
      classId: input.physicalClass.id,
      subjectId: input.subject.id,
      termId: input.termId,
      maxMarks: input.subject.maxMarks,
      catPercent: DEFAULT_CAT_PERCENT,
      scheme: newSheetScheme(input.physicalClass),
      createdById: input.userId,
    },
    update: {},
    select: { id: true, scheme: true, assessments: { select: { title: true } } },
  });
}

/** Thrown inside a transaction when a kind does not fit the sheet's scheme. */
export class WrongScheme extends Error {
  constructor(readonly scheme: SchemeName) {
    super("wrong scheme");
  }
}

/** Whether a kind of test belongs on a sheet of this scheme. */
export function fitsScheme(kind: string, scheme: SchemeName) {
  return scheme === "TVET"
    ? kind === "FORMATIVE" || kind === "INTEGRATED" || kind === "COMPREHENSIVE"
    : kind === "CAT" || kind === "EXAM";
}

/**
 * One statement for any number of scores, however slow the database's round
 * trips: a new mark records who entered it, a changed one who changed it, an
 * unchanged one is left be.
 */
export async function upsertScores(tx: Tx, schoolId: string, userId: string, scored: ScoredCell[]) {
  if (scored.length === 0) return;

  const values = Prisma.join(
    scored.map(
      (cell) =>
        Prisma.sql`(${randomUUID()}, ${schoolId}, ${cell.assessmentId}, ${cell.studentId}, ${cell.score}, ${userId}, ${userId}, now(), now())`,
    ),
  );

  await tx.$executeRaw`
    INSERT INTO "Mark" ("id", "schoolId", "assessmentId", "studentId", "score", "recordedById", "updatedById", "createdAt", "updatedAt")
    VALUES ${values}
    ON CONFLICT ("assessmentId", "studentId") DO UPDATE
      SET "score" = EXCLUDED."score", "updatedById" = EXCLUDED."updatedById", "updatedAt" = now()
      WHERE "Mark"."score" IS DISTINCT FROM EXCLUDED."score"`;
}
