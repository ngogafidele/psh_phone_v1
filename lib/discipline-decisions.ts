// Relative imports with explicit extensions, and the client passed in, so
// prisma/verify-discipline-decisions.mts runs these very functions under
// plain node.
import { TRANSACTION_OPTIONS } from "./constants.ts";
import { isBelowRedLine, pointsFromDeductions } from "./discipline.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { SchoolCategory, StudentStatus } from "./generated/prisma/enums.ts";
import { wordingFor, type Wording } from "./wording.ts";

/** The words a message uses when the caller gives none: General Education. */
const GENERAL_WORDING = wordingFor({ category: SchoolCategory.GENERAL_EDUCATION });

/**
 * Taking and deleting a decision below the red line (2026-11-28).
 *
 * Both lock the student's row first (`FOR UPDATE`), so two decisions for one
 * student, a decision and its deletion, or an expulsion and an enrolment
 * (`enrollExistingStudentAction` takes the same lock) run one after the
 * other rather than interleaving.
 */

type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

export type DecisionResult =
  | {
      ok: true;
      expelled: boolean;
      /** The decision taken (takeDecision), for the text that may follow it. */
      decisionId?: string;
      restoredStatus?: StudentStatus | null;
    }
  | { ok: false; error: string; field?: string };

/** The student's row, locked for the rest of the transaction; null if not found. */
export async function lockStudent(tx: Tx, schoolId: string, studentId: string) {
  const rows = await tx.$queryRaw<{ id: string; name: string; status: StudentStatus }[]>`
    SELECT "id", "name", "status"::text AS "status"
    FROM "Student"
    WHERE "id" = ${studentId} AND "schoolId" = ${schoolId} AND "deletedAt" IS NULL
    FOR UPDATE`;

  return rows[0] ?? null;
}

export type TakeDecisionInput = {
  schoolId: string;
  studentId: string;
  termId: string;
  decisionTypeId: string;
  /** "YYYY-MM-DD"; read only when the decision asks for dates. */
  startsOn?: string;
  endsOn?: string;
  notes?: string;
  decidedById: string;
  /**
   * The violation the decision answers (2026-11-28): a record whose
   * violation came with a decision. Without it, the decision is one below
   * the red line.
   */
  recordId?: string;
};

const utcDate = (value: string) => new Date(`${value}T00:00:00.000Z`);

/**
 * Records a decision for a student in the given term: below the red line, or
 * (with `recordId`) for a violation that came with a decision, which needs
 * no red line — the decision chosen may differ from the one proposed.
 *
 * Everything that decides it is read inside the transaction, after the lock:
 * the decision (this school's, and offered), the red line, the student's
 * points from the term's records, and the record (this student's, still
 * counting, this term, with a proposal no standing decision answers yet). A
 * student on or over the line without a record, or already expelled, is
 * refused. A decision that expels sets the student Expelled,
 * keeping the status they had (`statusBefore`) to give back if it is deleted,
 * and ends their class enrolment, history kept.
 */
export async function takeDecision(
  prisma: PrismaClient,
  input: TakeDecisionInput,
): Promise<DecisionResult> {
  return prisma.$transaction(async (tx) => {
    const student = await lockStudent(tx, input.schoolId, input.studentId);

    if (!student) {
      return { ok: false, error: "That student does not belong to this school." };
    }

    if (student.status === StudentStatus.EXPELLED) {
      return { ok: false, error: `${student.name} is already expelled.` };
    }

    const [type, setting, sum] = await Promise.all([
      tx.disciplineDecisionType.findFirst({
        where: { id: input.decisionTypeId, schoolId: input.schoolId, isActive: true },
        select: { id: true, name: true, expelsStudent: true, needsDates: true },
      }),
      tx.disciplineSetting.findUnique({
        where: { schoolId: input.schoolId },
        select: { redLine: true },
      }),
      tx.disciplineRecord.aggregate({
        where: {
          schoolId: input.schoolId,
          studentId: student.id,
          termId: input.termId,
          deletedAt: null,
        },
        _sum: { pointsDeducted: true },
      }),
    ]);

    if (!type) {
      return {
        ok: false,
        error: "That decision is not offered by this school.",
        field: "decisionTypeId",
      };
    }

    const redLine = setting?.redLine ?? null;
    const current = pointsFromDeductions(sum._sum.pointsDeducted ?? 0).current;

    if (input.recordId) {
      const record = await tx.disciplineRecord.findFirst({
        where: {
          id: input.recordId,
          schoolId: input.schoolId,
          studentId: student.id,
          termId: input.termId,
          deletedAt: null,
          proposedDecisionTypeId: { not: null },
        },
        select: { id: true, decisions: { where: { deletedAt: null }, select: { id: true } } },
      });

      if (!record) {
        return { ok: false, error: "That violation does not call for a decision this term." };
      }

      if (record.decisions.length > 0) {
        return { ok: false, error: "A decision has already been taken for that violation." };
      }
    } else {
      if (redLine === null) {
        return { ok: false, error: "The school has no red line, so no decision is needed." };
      }

      if (!isBelowRedLine(current, redLine)) {
        return {
          ok: false,
          error: `${student.name} has ${current} points, not under the red line of ${redLine}.`,
        };
      }
    }

    if (type.needsDates) {
      if (!input.startsOn) {
        return { ok: false, error: `${type.name} needs a start date.`, field: "startsOn" };
      }

      if (!input.endsOn) {
        return { ok: false, error: `${type.name} needs an end date.`, field: "endsOn" };
      }

      if (input.endsOn < input.startsOn) {
        return { ok: false, error: "The end cannot be before the start.", field: "endsOn" };
      }
    }

    // One moment for the decision and the enrolment it ends, so the class a
    // student was expelled from is the one whose enrolment ended exactly then
    // (`listExpelledFromClass`), however many classes they passed through.
    const now = new Date();

    const decision = await tx.disciplineDecision.create({
      select: { id: true },
      data: {
        schoolId: input.schoolId,
        studentId: student.id,
        termId: input.termId,
        decisionTypeId: type.id,
        pointsAtDecision: current,
        redLineAtDecision: redLine,
        expelledStudent: type.expelsStudent,
        statusBefore: type.expelsStudent ? student.status : null,
        startsOn: type.needsDates && input.startsOn ? utcDate(input.startsOn) : null,
        endsOn: type.needsDates && input.endsOn ? utcDate(input.endsOn) : null,
        notes: input.notes ?? null,
        decidedById: input.decidedById,
        decidedAt: now,
        ...(input.recordId
          ? { disciplineRecordId: input.recordId, disciplineRecordSchoolId: input.schoolId }
          : {}),
      },
    });

    if (type.expelsStudent) {
      await tx.student.update({
        where: { id: student.id },
        data: { status: StudentStatus.EXPELLED },
      });

      // Ended, never deleted: the record of their class stays.
      await tx.studentClassEnrollment.updateMany({
        where: { schoolId: input.schoolId, studentId: student.id, isActive: true },
        data: { isActive: false, endedAt: now },
      });
    }

    return { ok: true, expelled: type.expelsStudent, decisionId: decision.id };
  }, TRANSACTION_OPTIONS);
}

/** What an undone expulsion gave back (2026-11-28). */
export type Restored = {
  status: StudentStatus;
  /** The class they are back in, or why not (they are then enrolled by hand). */
  className: string | null;
  classNote: string | null;
};

/**
 * Gives a student back what an expulsion took, inside the caller's
 * transaction and under its lock on the student row: the status they had
 * before, and the enrolment the expulsion ended — the one whose `endedAt` is
 * the decision's `decidedAt`. The class is given back only when it has room
 * and the student holds no other active enrolment that year (the partial
 * unique index allows one); otherwise the status still comes back, and
 * `classNote` says why the class did not.
 */
async function restoreFromExpulsion(
  tx: Tx,
  schoolId: string,
  studentId: string,
  expulsion: { decidedAt: Date; statusBefore: StudentStatus },
  w: Wording = GENERAL_WORDING,
): Promise<Restored> {
  await tx.student.update({ where: { id: studentId }, data: { status: expulsion.statusBefore } });

  const ended = await tx.studentClassEnrollment.findFirst({
    where: { schoolId, studentId, isActive: false, endedAt: expulsion.decidedAt },
    select: {
      id: true,
      academicYearId: true,
      class: { select: { id: true, name: true, capacity: true } },
    },
  });

  const status = expulsion.statusBefore;

  if (!ended) {
    return { status, className: null, classNote: `They were in no ${w.class} when expelled.` };
  }

  const [elsewhere, filled] = await Promise.all([
    tx.studentClassEnrollment.count({
      where: { schoolId, studentId, academicYearId: ended.academicYearId, isActive: true },
    }),
    tx.studentClassEnrollment.count({
      where: { schoolId, classId: ended.class.id, isActive: true },
    }),
  ]);

  if (elsewhere > 0) {
    return { status, className: null, classNote: `They are already in another ${w.class} this year.` };
  }

  if (filled >= ended.class.capacity) {
    return {
      status,
      className: null,
      classNote: `${ended.class.name} is full (${filled} of ${ended.class.capacity}); enrol them by hand once there is room.`,
    };
  }

  await tx.studentClassEnrollment.update({
    where: { id: ended.id },
    data: { isActive: true, endedAt: null },
  });

  return { status, className: ended.class.name, classNote: null };
}

/**
 * Deletes a decision, softly: who and when are kept, and it stops counting.
 * If it expelled the student, and no other standing decision expels them,
 * the student gets back the status they had before and, when there is room,
 * their class (`restoreFromExpulsion`), as Undo expulsion does.
 */
export async function deleteDecision(
  prisma: PrismaClient,
  input: { schoolId: string; decisionId: string; deletedById: string; wording?: Wording },
): Promise<DecisionResult & { restored?: Restored | null }> {
  const decision = await prisma.disciplineDecision.findFirst({
    where: { id: input.decisionId, schoolId: input.schoolId, deletedAt: null },
    select: { id: true, studentId: true, expelledStudent: true, statusBefore: true, decidedAt: true },
  });

  if (!decision) {
    return { ok: false, error: "That decision was not found. It may already have been deleted." };
  }

  return prisma.$transaction(async (tx) => {
    const student = await lockStudent(tx, input.schoolId, decision.studentId);

    // Conditional on still standing, so a second press deletes nothing twice.
    const { count } = await tx.disciplineDecision.updateMany({
      where: { id: decision.id, schoolId: input.schoolId, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: input.deletedById },
    });

    if (count === 0) {
      return { ok: false, error: "That decision was not found. It may already have been deleted." };
    }

    if (!decision.expelledStudent || !student || student.status !== StudentStatus.EXPELLED) {
      return { ok: true, expelled: false, restoredStatus: null, restored: null };
    }

    const otherExpulsions = await tx.disciplineDecision.count({
      where: {
        schoolId: input.schoolId,
        studentId: student.id,
        expelledStudent: true,
        deletedAt: null,
      },
    });

    if (otherExpulsions > 0 || !decision.statusBefore) {
      return { ok: true, expelled: false, restoredStatus: null, restored: null };
    }

    const restored = await restoreFromExpulsion(tx, input.schoolId, student.id, {
      decidedAt: decision.decidedAt,
      statusBefore: decision.statusBefore,
    }, input.wording);

    return { ok: true, expelled: false, restoredStatus: restored.status, restored };
  }, TRANSACTION_OPTIONS);
}

/**
 * Undo expulsion (2026-11-28, administrators and monitors): every standing
 * decision that expels the student is deleted, softly, and the student gets
 * back the status they had before the first and, when there is room, the
 * class it took them out of. Refused for a student who is not expelled.
 */
export async function undoExpulsion(
  prisma: PrismaClient,
  input: { schoolId: string; studentId: string; undoneById: string; wording?: Wording },
): Promise<{ ok: true; restored: Restored } | { ok: false; error: string }> {
  return prisma.$transaction(async (tx) => {
    const student = await lockStudent(tx, input.schoolId, input.studentId);

    if (!student) {
      return { ok: false, error: "That student was not found." };
    }

    if (student.status !== StudentStatus.EXPELLED) {
      return { ok: false, error: `${student.name} is not expelled.` };
    }

    const expulsions = await tx.disciplineDecision.findMany({
      where: { schoolId: input.schoolId, studentId: student.id, expelledStudent: true, deletedAt: null },
      orderBy: { decidedAt: "asc" },
      select: { id: true, decidedAt: true, statusBefore: true },
    });
    const first = expulsions[0];
    const latest = expulsions.at(-1);

    if (!first?.statusBefore || !latest) {
      return { ok: false, error: `No decision expelling ${student.name} was found.` };
    }

    await tx.disciplineDecision.updateMany({
      where: { id: { in: expulsions.map((decision) => decision.id) }, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: input.undoneById },
    });

    // The status from before the first; the class the latest took them out of.
    const restored = await restoreFromExpulsion(tx, input.schoolId, student.id, {
      decidedAt: latest.decidedAt,
      statusBefore: first.statusBefore,
    }, input.wording);

    return { ok: true, restored };
  }, TRANSACTION_OPTIONS);
}
