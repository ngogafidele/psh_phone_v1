// Relative imports only, so the verification script can share this with
// `nextStaffNumber` under plain node.
import type { PrismaClient } from "./generated/prisma/client.ts";

/** Digits in the sequence segment: KHA-STF-0001. */
export const STAFF_NUMBER_SEQUENCE_WIDTH = 4;

/**
 * Assembles a staff number: the school's student-ID prefix, a fixed STF marker
 * and a sequence, e.g. KHA-STF-0001. The same shape the seed issues, so new
 * staff continue the existing series rather than starting a second one.
 */
export function formatStaffNumber(prefix: string, sequence: number) {
  return `${prefix}-STF-${String(sequence).padStart(
    STAFF_NUMBER_SEQUENCE_WIDTH,
    "0",
  )}`;
}

/**
 * The highest sequence already issued under this prefix, read from the numbers
 * themselves — the same reasoning as `highestIssuedSequence` for students: a
 * counter column would drift, and the numbers are what has to stay unique.
 */
export async function highestIssuedStaffSequence(
  db: PrismaClient,
  schoolId: string,
  prefix: string,
): Promise<number> {
  const stem = `${prefix}-STF-`;

  const issued = await db.staffMember.findMany({
    where: { schoolId, staffNumber: { startsWith: stem } },
    select: { staffNumber: true },
  });

  return issued.reduce((max, { staffNumber }) => {
    const tail = Number.parseInt(staffNumber.slice(stem.length), 10);

    return Number.isFinite(tail) && tail > max ? tail : max;
  }, 0);
}
