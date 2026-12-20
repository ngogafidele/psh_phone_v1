// Relative imports only, so the bulk import and its verification script can
// share this with `nextStudentNumber` under plain node.
import type { PrismaClient } from "./generated/prisma/client.ts";

/** Digits in the sequence segment: KHA20260001. */
export const STUDENT_NUMBER_SEQUENCE_WIDTH = 4;

/** The school's prefix and the academic year its new numbers are issued under. */
export type StudentNumberStem = { prefix: string; startYear: number };

/**
 * Assembles a student number from its three parts, unseparated: KHA20260001.
 *
 * It stays unambiguous without delimiters because the prefix is letters-only
 * (enforced by `createSchoolSchema`) and both numeric parts are fixed width —
 * so the letter/digit boundary ends the prefix, and the last four digits are
 * always the sequence.
 */
export function formatStudentNumber(
  prefix: string,
  startYear: number,
  sequence: number,
) {
  return `${prefix}${startYear}${String(sequence).padStart(
    STUDENT_NUMBER_SEQUENCE_WIDTH,
    "0",
  )}`;
}

/**
 * The highest sequence already issued under this stem, read from the numbers
 * themselves rather than from a counter column. A counter would drift the
 * moment a row was deleted or imported, and the numbers are the only thing
 * that actually has to stay unique.
 *
 * Compared numerically, not as text: the tail is parsed to an integer so a
 * legacy 3-digit "024" and a current "0024" order the same way, and widening
 * the sequence later cannot make the generator start again from 1.
 */
export async function highestIssuedSequence(
  db: PrismaClient,
  schoolId: string,
  { prefix, startYear }: StudentNumberStem,
): Promise<number> {
  const stem = `${prefix}${startYear}`;

  const issued = await db.student.findMany({
    where: { schoolId, studentNumber: { startsWith: stem } },
    select: { studentNumber: true },
  });

  return issued.reduce((max, { studentNumber }) => {
    const tail = Number.parseInt(studentNumber.slice(stem.length), 10);

    return Number.isFinite(tail) && tail > max ? tail : max;
  }, 0);
}
