/**
 * Data-layer checks for decisions below the red line (2026-11-28).
 *
 * Runs the real `takeDecision` and `deleteDecision` (lib/discipline-decisions.ts)
 * against the real database, on a school, a class, students and a user of its
 * own:
 *
 * - refusals: no red line, a student on the line, a retired decision, another
 *   school's decision, missing dates, an already expelled student;
 * - what is snapshotted: the points, the line, whether it expelled, the status
 *   before; dates only when asked for;
 * - the standing (`decisionStanding`) following further loss;
 * - an expulsion: Expelled, enrolment ended (kept), and deleting it gives the
 *   status back, but not while another expulsion stands;
 * - two expulsions at once: the row lock lets one through;
 * - Undo expulsion: status and class back, a full class or another class
 *   meanwhile giving the status only, and deleting the decision doing the same;
 * - the CHECKs (points under the line, dates, deleted pair, statusBefore), the
 *   unique name, composite FKs and RESTRICT;
 * - a text about a decision (stage 3): its subject pair and school copy, still
 *   exactly one subject, and another school's decision refused;
 * - violations that come with a decision: a decision taken for the record
 *   (no red line needed), once only, its proposal reopening when deleted,
 *   and the new CHECKs.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-discipline-decisions.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { decisionStanding } from "../lib/discipline.ts";
import { deleteDecision, takeDecision, undoExpulsion } from "../lib/discipline-decisions.ts";
import { Prisma, PrismaClient } from "../lib/generated/prisma/client.ts";
import { SmsProviderKind, StudentStatus } from "../lib/generated/prisma/enums.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const SLUG = "zz-verify-decisions";
const EMAIL = "zz-verify-decisions@sms.invalid";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

/** The error's code, plus the index or, for a CHECK, the message naming it. */
async function rejected(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const meta = error.meta as
        | {
            driverAdapterError?: {
              cause?: { constraint?: { index?: string }; originalMessage?: string };
            };
          }
        | undefined;
      const cause = meta?.driverAdapterError?.cause;
      const detail = cause?.constraint?.index ?? cause?.originalMessage ?? "";
      return detail ? `${error.code} ${detail}` : error.code;
    }
    return error instanceof Error ? error.message.split("\n").at(-1)!.slice(0, 160) : "error";
  }
}

async function withRetry<T>(work: () => Promise<T>, tries = 4): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_500 * attempt));
    }
  }
}

async function cleanup() {
  const schools = await withRetry(() =>
    prisma.school.findMany({ where: { slug: { startsWith: SLUG } }, select: { id: true } }),
  );
  const ids = schools.map((school) => school.id);

  // RESTRICT rows first (texts, decisions, records hold users, terms, types),
  // then the schools, then the user.
  await withRetry(() => prisma.smsMessage.deleteMany({ where: { schoolId: { in: ids } } }));
  await withRetry(() => prisma.disciplineDecision.deleteMany({ where: { schoolId: { in: ids } } }));
  await withRetry(() => prisma.disciplineRecord.deleteMany({ where: { schoolId: { in: ids } } }));
  await withRetry(() => prisma.disciplineSetting.deleteMany({ where: { schoolId: { in: ids } } }));
  // Violations hold decision types by RESTRICT, and a school's cascade may
  // reach the types first (gotchas: RESTRICT and a cascade from School).
  await withRetry(() =>
    prisma.violation.updateMany({
      where: { schoolId: { in: ids } },
      data: { decisionTypeId: null, decisionTypeSchoolId: null },
    }),
  );
  await withRetry(() => prisma.school.deleteMany({ where: { id: { in: ids } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: EMAIL } }));
}

await cleanup();

try {
  const makeSchool = (suffix: string) =>
    prisma.school.create({
      data: {
        name: `[verify-decisions] ${suffix}`,
        slug: `${SLUG}-${suffix}`,
        type: "PRIMARY",
        residency: "DAY",
        location: "Test",
        studentNumberPrefix: `ZZD${suffix.toUpperCase()}`,
      },
    });
  const school = await makeSchool("a");
  const other = await makeSchool("b");
  const user = await prisma.user.create({
    data: { email: EMAIL, name: "Verify Decisions", passwordHash: "x" },
  });
  const year = await prisma.academicYear.create({
    data: {
      schoolId: school.id,
      name: "2099-2100",
      startDate: new Date("2099-09-01T00:00:00Z"),
      endDate: new Date("2100-08-31T00:00:00Z"),
      isCurrent: true,
    },
  });
  const term = await prisma.term.create({
    data: {
      schoolId: school.id,
      academicYearId: year.id,
      name: "Term 1",
      sequence: 1,
      startDate: new Date("2099-09-01T00:00:00Z"),
      endDate: new Date("2099-12-20T00:00:00Z"),
      isCurrent: true,
    },
  });
  const klass = await prisma.physicalClass.create({
    data: { schoolId: school.id, academicYearId: year.id, name: "P1 Verify", level: "Primary 1", capacity: 50 },
  });
  const violation = await prisma.violation.create({
    data: { schoolId: school.id, name: "Fighting", category: "BEHAVIOR", defaultDeduction: 40 },
  });
  const [warn, suspend, expel] = await Promise.all([
    prisma.disciplineDecisionType.create({ data: { schoolId: school.id, name: "Parents summoned" } }),
    prisma.disciplineDecisionType.create({
      data: { schoolId: school.id, name: "Suspension", needsDates: true },
    }),
    prisma.disciplineDecisionType.create({
      data: { schoolId: school.id, name: "Definitive suspension", expelsStudent: true },
    }),
  ]);
  const otherType = await prisma.disciplineDecisionType.create({
    data: { schoolId: other.id, name: "Elsewhere" },
  });

  let number = 0;
  async function student(deducted: number) {
    number += 1;
    const created = await prisma.student.create({
      data: {
        schoolId: school.id,
        studentNumber: `ZZDA2099${String(number).padStart(4, "0")}`,
        name: `Verify Student ${number}`,
        admissionDate: new Date("2099-09-01T00:00:00Z"),
        status: StudentStatus.ACTIVE,
      },
    });
    await prisma.studentClassEnrollment.create({
      data: { schoolId: school.id, studentId: created.id, classId: klass.id, academicYearId: year.id },
    });
    if (deducted > 0) await deduct(created.id, deducted);
    return created;
  }

  async function deduct(studentId: string, points: number) {
    await prisma.disciplineRecord.create({
      data: {
        schoolId: school.id,
        studentId,
        violationId: violation.id,
        termId: term.id,
        recordedById: user.id,
        pointsDeducted: points,
        occurredAt: new Date("2099-10-01T00:00:00Z"),
      },
    });
  }

  const base = (studentId: string, decisionTypeId: string) => ({
    schoolId: school.id,
    studentId,
    termId: term.id,
    decisionTypeId,
    decidedById: user.id,
  });

  // -------------------------------------------------------------------------
  console.log("Refusals");

  const low = await student(25); // 15 points
  let result = await takeDecision(prisma, base(low.id, warn.id));
  ok("no red line: refused", !result.ok && result.error.includes("no red line"), JSON.stringify(result));

  await prisma.disciplineSetting.create({ data: { schoolId: school.id, redLine: 20, changedById: user.id } });

  const onLine = await student(20); // 20 points
  result = await takeDecision(prisma, base(onLine.id, warn.id));
  ok("a student on the line: refused", !result.ok && result.error.includes("not under"), JSON.stringify(result));

  result = await takeDecision(prisma, base(low.id, otherType.id));
  ok("another school's decision: refused", !result.ok && result.field === "decisionTypeId");

  result = await takeDecision(prisma, base(low.id, suspend.id));
  ok("a decision needing dates, without them: refused on the start", !result.ok && result.field === "startsOn");

  result = await takeDecision(prisma, { ...base(low.id, suspend.id), startsOn: "2099-10-05", endsOn: "2099-10-01" });
  ok("an end before the start: refused on the end", !result.ok && result.field === "endsOn");

  await prisma.disciplineDecisionType.update({ where: { id: warn.id }, data: { isActive: false } });
  result = await takeDecision(prisma, base(low.id, warn.id));
  ok("a retired decision: refused", !result.ok && result.field === "decisionTypeId");
  await prisma.disciplineDecisionType.update({ where: { id: warn.id }, data: { isActive: true } });

  ok("nothing was written by the refusals", (await prisma.disciplineDecision.count({ where: { schoolId: school.id } })) === 0);

  // -------------------------------------------------------------------------
  console.log("Taking a decision");

  result = await takeDecision(prisma, { ...base(low.id, warn.id), startsOn: "2099-10-01", endsOn: "2099-10-02", notes: "Met the parents" });
  ok("a plain decision is recorded", result.ok && !result.expelled);
  const first = await prisma.disciplineDecision.findFirstOrThrow({ where: { studentId: low.id } });
  ok("it snapshots the points and the line", first.pointsAtDecision === 15 && first.redLineAtDecision === 20);
  ok("it did not expel, so no status is kept", !first.expelledStudent && first.statusBefore === null);
  ok("dates are dropped when the decision does not ask for them", first.startsOn === null && first.endsOn === null);
  ok("notes and the decider are kept", first.notes === "Met the parents" && first.decidedById === user.id);
  ok("standing: decided at 15", decisionStanding(15, 20, first.pointsAtDecision) === "decided");

  await deduct(low.id, 2); // 13 points
  ok("standing after losing more: needs a new decision", decisionStanding(13, 20, first.pointsAtDecision) === "needs-decision");

  result = await takeDecision(prisma, { ...base(low.id, suspend.id), startsOn: "2099-10-05", endsOn: "2099-10-09" });
  ok("a suspension with dates is recorded", result.ok);
  const second = await prisma.disciplineDecision.findFirstOrThrow({
    where: { studentId: low.id, decisionTypeId: suspend.id },
  });
  ok(
    "its dates and the new points are kept",
    second.pointsAtDecision === 13 &&
      second.startsOn?.toISOString().slice(0, 10) === "2099-10-05" &&
      second.endsOn?.toISOString().slice(0, 10) === "2099-10-09",
  );

  // -------------------------------------------------------------------------
  console.log("Expelling, and deleting");

  const out = await student(30); // 10 points
  await prisma.student.update({ where: { id: out.id }, data: { status: StudentStatus.INACTIVE } });
  result = await takeDecision(prisma, base(out.id, expel.id));
  ok("an expelling decision is recorded", result.ok && result.expelled);
  const expelledRow = await prisma.student.findUniqueOrThrow({ where: { id: out.id } });
  ok("the student is Expelled", expelledRow.status === StudentStatus.EXPELLED);
  const enrolments = await prisma.studentClassEnrollment.findMany({ where: { studentId: out.id } });
  ok(
    "their enrolment is ended, not deleted",
    enrolments.length === 1 && !enrolments[0]!.isActive && enrolments[0]!.endedAt !== null,
  );
  const expulsion = await prisma.disciplineDecision.findFirstOrThrow({ where: { studentId: out.id } });
  ok("it keeps the status before (Inactive)", expulsion.expelledStudent && expulsion.statusBefore === StudentStatus.INACTIVE);
  // The class they were expelled from is found by this (listExpelledFromClass).
  ok(
    "the enrolment ended at the very moment of the decision",
    enrolments[0]!.endedAt?.getTime() === expulsion.decidedAt.getTime(),
  );

  result = await takeDecision(prisma, base(out.id, warn.id));
  ok("an expelled student gets no further decision", !result.ok && result.error.includes("already expelled"));

  // A second expulsion standing (written directly, as an older one would be):
  // deleting the first must not give the status back.
  const extra = await prisma.disciplineDecision.create({
    data: {
      schoolId: school.id,
      studentId: out.id,
      termId: term.id,
      decisionTypeId: expel.id,
      pointsAtDecision: 10,
      redLineAtDecision: 20,
      expelledStudent: true,
      statusBefore: StudentStatus.ACTIVE,
      decidedById: user.id,
    },
  });
  result = await deleteDecision(prisma, { schoolId: school.id, decisionId: expulsion.id, deletedById: user.id });
  ok("deleting one of two expulsions succeeds", result.ok && result.restoredStatus === null);
  ok(
    "and the student stays Expelled",
    (await prisma.student.findUniqueOrThrow({ where: { id: out.id } })).status === StudentStatus.EXPELLED,
  );
  const deletedRow = await prisma.disciplineDecision.findUniqueOrThrow({ where: { id: expulsion.id } });
  ok("the deleted decision is kept, with who and when", deletedRow.deletedById === user.id && deletedRow.deletedAt !== null);

  result = await deleteDecision(prisma, { schoolId: school.id, decisionId: expulsion.id, deletedById: user.id });
  ok("deleting it again finds nothing", !result.ok);

  result = await deleteDecision(prisma, { schoolId: other.id, decisionId: extra.id, deletedById: user.id });
  ok("another school cannot delete it", !result.ok);

  result = await deleteDecision(prisma, { schoolId: school.id, decisionId: extra.id, deletedById: user.id });
  ok("deleting the last expulsion gives back its status before", result.ok && result.restoredStatus === StudentStatus.ACTIVE);
  ok(
    "the student is Active again",
    (await prisma.student.findUniqueOrThrow({ where: { id: out.id } })).status === StudentStatus.ACTIVE,
  );
  ok(
    "but not back in a class",
    (await prisma.studentClassEnrollment.count({ where: { studentId: out.id, isActive: true } })) === 0,
  );

  // -------------------------------------------------------------------------
  console.log("Two expulsions at once");

  // A student who left one class for another, then was expelled: only the
  // second enrolment ends at the expulsion, so only that class lists them.
  const mover = await student(35);
  const klass2 = await prisma.physicalClass.create({
    data: { schoolId: school.id, academicYearId: year.id, name: "P1 Verify B", level: "Primary 1", capacity: 50 },
  });
  await prisma.studentClassEnrollment.updateMany({
    where: { studentId: mover.id, isActive: true },
    data: { isActive: false, endedAt: new Date(Date.now() - 60_000) },
  });
  await prisma.studentClassEnrollment.create({
    data: { schoolId: school.id, studentId: mover.id, classId: klass2.id, academicYearId: year.id },
  });
  await takeDecision(prisma, base(mover.id, expel.id));
  const moverExpulsion = await prisma.disciplineDecision.findFirstOrThrow({ where: { studentId: mover.id } });
  const moverEnded = await prisma.studentClassEnrollment.findMany({
    where: { studentId: mover.id, endedAt: moverExpulsion.decidedAt },
    select: { classId: true },
  });
  ok(
    "only the class they were in when expelled matches the decision's moment",
    moverEnded.length === 1 && moverEnded[0]!.classId === klass2.id,
  );

  // -------------------------------------------------------------------------
  console.log("Undo expulsion");

  let undone = await undoExpulsion(prisma, { schoolId: school.id, studentId: mover.id, undoneById: user.id });
  ok(
    "undo gives back the status and the class they were expelled from",
    undone.ok && undone.restored.status === StudentStatus.ACTIVE && undone.restored.className === "P1 Verify B",
    JSON.stringify(undone),
  );
  ok(
    "they are actively enrolled there again, and only there",
    (await prisma.studentClassEnrollment.findMany({ where: { studentId: mover.id, isActive: true } }))
      .map((e) => e.classId).join() === klass2.id,
  );
  ok(
    "the expelling decision is deleted, with who",
    (await prisma.disciplineDecision.findFirstOrThrow({ where: { id: moverExpulsion.id } })).deletedById === user.id,
  );
  undone = await undoExpulsion(prisma, { schoolId: school.id, studentId: mover.id, undoneById: user.id });
  ok("undoing again is refused: not expelled", !undone.ok && undone.error.includes("not expelled"));

  // A full class: the status comes back, the class does not, and it says why.
  const small = await prisma.physicalClass.create({
    data: { schoolId: school.id, academicYearId: year.id, name: "P1 Verify Small", level: "Primary 1", capacity: 1 },
  });
  const full = await student(35);
  await prisma.studentClassEnrollment.updateMany({ where: { studentId: full.id }, data: { classId: small.id } });
  await takeDecision(prisma, base(full.id, expel.id));
  const filler = await student(0);
  await prisma.studentClassEnrollment.updateMany({ where: { studentId: filler.id }, data: { classId: small.id } });
  undone = await undoExpulsion(prisma, { schoolId: school.id, studentId: full.id, undoneById: user.id });
  ok(
    "a full class: the status comes back, the class does not, and the note says it is full",
    undone.ok &&
      undone.restored.status === StudentStatus.ACTIVE &&
      undone.restored.className === null &&
      (undone.restored.classNote ?? "").includes("full"),
    JSON.stringify(undone),
  );

  // Deleting the expelling decision does what Undo does.
  const viaDelete = await student(35);
  await takeDecision(prisma, base(viaDelete.id, expel.id));
  const viaDeleteDecision = await prisma.disciplineDecision.findFirstOrThrow({ where: { studentId: viaDelete.id } });
  const deleted = await deleteDecision(prisma, { schoolId: school.id, decisionId: viaDeleteDecision.id, deletedById: user.id });
  ok(
    "deleting the expelling decision also gives back the class",
    deleted.ok && deleted.restored?.className === "P1 Verify",
    JSON.stringify(deleted),
  );

  const raced = await student(35);
  const both = await Promise.all([
    takeDecision(prisma, base(raced.id, expel.id)),
    takeDecision(prisma, base(raced.id, expel.id)),
  ]);
  ok(
    "the row lock lets exactly one through",
    both.filter((entry) => entry.ok).length === 1 &&
      both.some((entry) => !entry.ok && entry.error.includes("already expelled")),
    JSON.stringify(both),
  );
  ok("one decision was written", (await prisma.disciplineDecision.count({ where: { studentId: raced.id } })) === 1);

  // -------------------------------------------------------------------------
  console.log("Constraints");

  const row = (data: Partial<Prisma.DisciplineDecisionUncheckedCreateInput>) =>
    prisma.disciplineDecision.create({
      data: {
        schoolId: school.id,
        studentId: low.id,
        termId: term.id,
        decisionTypeId: warn.id,
        pointsAtDecision: 10,
        redLineAtDecision: 20,
        expelledStudent: false,
        decidedById: user.id,
        ...data,
      },
    });

  const checks: [string, Partial<Prisma.DisciplineDecisionUncheckedCreateInput>, string][] = [
    ["points on the line", { pointsAtDecision: 20 }, "DisciplineDecision_points_check"],
    ["a line of 40", { redLineAtDecision: 40, pointsAtDecision: 10 }, "DisciplineDecision_points_check"],
    ["one date only", { startsOn: new Date("2099-10-01T00:00:00Z") }, "DisciplineDecision_dates_check"],
    [
      "dates out of order",
      { startsOn: new Date("2099-10-05T00:00:00Z"), endsOn: new Date("2099-10-01T00:00:00Z") },
      "DisciplineDecision_dates_check",
    ],
    ["deleted with no one", { deletedAt: new Date() }, "DisciplineDecision_deleted_check"],
    ["expelled with no status before", { expelledStudent: true }, "DisciplineDecision_statusBefore_check"],
    [
      "a status before without expelling",
      { statusBefore: StudentStatus.ACTIVE },
      "DisciplineDecision_statusBefore_check",
    ],
    [
      "Expelled as the status before",
      { expelledStudent: true, statusBefore: StudentStatus.EXPELLED },
      "DisciplineDecision_statusBefore_check",
    ],
  ];
  for (const [label, data, constraint] of checks) {
    const outcome = await rejected(() => row(data));
    ok(`refused: ${label}`, outcome !== null && outcome.includes(constraint), outcome ?? "accepted");
  }

  const crossSchool = await rejected(() => row({ decisionTypeId: otherType.id }));
  ok("another school's decision type breaks the composite FK", crossSchool !== null && crossSchool.startsWith("P2003"), crossSchool ?? "accepted");

  ok(
    "a decision type's name is unique in the school",
    (await rejected(() =>
      prisma.disciplineDecisionType.create({ data: { schoolId: school.id, name: "Suspension" } }),
    )) === "P2002 DisciplineDecisionType_schoolId_name_key",
  );

  const typeDelete = await rejected(() => prisma.disciplineDecisionType.delete({ where: { id: warn.id } }));
  ok("a decision type in use cannot be deleted (RESTRICT)", typeDelete !== null, typeDelete ?? "deleted");

  // -------------------------------------------------------------------------
  console.log("Violations that come with a decision");

  await prisma.violation.update({
    where: { id: violation.id },
    data: { decisionTypeId: warn.id, decisionTypeSchoolId: school.id },
  });
  const proposed = await student(0);
  // As recordViolationAction writes it: the proposal snapshotted on the record.
  const proposalRecord = await prisma.disciplineRecord.create({
    data: {
      schoolId: school.id,
      studentId: proposed.id,
      violationId: violation.id,
      termId: term.id,
      recordedById: user.id,
      pointsDeducted: 2,
      occurredAt: new Date("2099-10-02T00:00:00Z"),
      proposedDecisionTypeId: warn.id,
      proposedDecisionTypeSchoolId: school.id,
    },
  });
  const openFor = (studentId: string) =>
    prisma.disciplineRecord.count({
      where: {
        schoolId: school.id,
        studentId,
        termId: term.id,
        deletedAt: null,
        proposedDecisionTypeId: { not: null },
        decisions: { none: { deletedAt: null } },
      },
    });
  ok("the record's proposal is open", (await openFor(proposed.id)) === 1);
  ok(
    "standing: needs a decision at 38 points, above the line",
    decisionStanding(38, 20, null, await openFor(proposed.id)) === "needs-decision",
  );

  result = await takeDecision(prisma, base(proposed.id, warn.id));
  ok("without the record, a student above the line is still refused", !result.ok);

  result = await takeDecision(prisma, {
    ...base(proposed.id, suspend.id),
    recordId: proposalRecord.id,
    startsOn: "2099-10-05",
    endsOn: "2099-10-06",
  });
  ok("for the record, another decision than the proposed one is taken", result.ok, JSON.stringify(result));
  const forRecord = await prisma.disciplineDecision.findFirstOrThrow({
    where: { disciplineRecordId: proposalRecord.id },
  });
  ok(
    "it is linked to the record, with the points and the line then",
    forRecord.disciplineRecordSchoolId === school.id &&
      forRecord.pointsAtDecision === 38 &&
      forRecord.redLineAtDecision === 20,
  );
  ok("the proposal is now answered", (await openFor(proposed.id)) === 0);

  result = await takeDecision(prisma, { ...base(proposed.id, warn.id), recordId: proposalRecord.id });
  ok("a second decision for the same record is refused", !result.ok && result.error.includes("already"));

  result = await takeDecision(prisma, { ...base(low.id, warn.id), recordId: proposalRecord.id });
  ok("another student's record is refused", !result.ok);

  await deleteDecision(prisma, { schoolId: school.id, decisionId: forRecord.id, deletedById: user.id });
  ok("deleting that decision reopens the proposal", (await openFor(proposed.id)) === 1);

  await prisma.disciplineSetting.update({ where: { schoolId: school.id }, data: { redLine: null } });
  result = await takeDecision(prisma, { ...base(proposed.id, warn.id), recordId: proposalRecord.id });
  const noLine = await prisma.disciplineDecision.findFirst({
    where: { disciplineRecordId: proposalRecord.id, deletedAt: null },
  });
  ok(
    "with no red line at all, a decision for the record is taken, its line empty",
    result.ok && noLine?.redLineAtDecision === null,
    JSON.stringify(result),
  );
  result = await takeDecision(prisma, base(low.id, warn.id));
  ok("but one without a record still needs a red line", !result.ok && result.error.includes("no red line"));
  await prisma.disciplineSetting.update({ where: { schoolId: school.id }, data: { redLine: 20 } });

  const vdChecks: [string, () => Promise<unknown>, string][] = [
    [
      "a violation's decision copy naming another school",
      () =>
        prisma.violation.update({
          where: { id: violation.id },
          data: { decisionTypeId: warn.id, decisionTypeSchoolId: other.id },
        }),
      "Violation_decisionType",
    ],
    [
      "a record's proposal without its school copy",
      () =>
        prisma.disciplineRecord.update({
          where: { id: proposalRecord.id },
          data: { proposedDecisionTypeSchoolId: null },
        }),
      "DisciplineRecord_proposedDecisionType_pair_check",
    ],
    [
      "a red line decision with no red line",
      () =>
        prisma.disciplineDecision.create({
          data: {
            schoolId: school.id,
            studentId: low.id,
            termId: term.id,
            decisionTypeId: warn.id,
            pointsAtDecision: 5,
            redLineAtDecision: null,
            expelledStudent: false,
            decidedById: user.id,
          },
        }),
      "DisciplineDecision_points_check",
    ],
    [
      "a decision's record without its school copy",
      () =>
        prisma.disciplineDecision.create({
          data: {
            schoolId: school.id,
            studentId: proposed.id,
            termId: term.id,
            decisionTypeId: warn.id,
            pointsAtDecision: 38,
            expelledStudent: false,
            decidedById: user.id,
            disciplineRecordId: proposalRecord.id,
          },
        }),
      "DisciplineDecision_disciplineRecord_pair_check",
    ],
  ];
  for (const [label, run, constraint] of vdChecks) {
    const outcome = await rejected(run);
    ok(`refused: ${label}`, outcome !== null && outcome.includes(constraint), outcome ?? "accepted");
  }

  // -------------------------------------------------------------------------
  console.log("A text about a decision");

  const decision = await prisma.disciplineDecision.findFirstOrThrow({
    where: { studentId: low.id, deletedAt: null },
  });
  const otherSchoolDecision = await prisma.disciplineDecision.create({
    data: {
      schoolId: other.id,
      studentId: (
        await prisma.student.create({
          data: {
            schoolId: other.id,
            studentNumber: "ZZDB20990001",
            name: "Verify Elsewhere",
            admissionDate: new Date("2099-09-01T00:00:00Z"),
          },
        })
      ).id,
      termId: (
        await prisma.term.create({
          data: {
            schoolId: other.id,
            academicYearId: (
              await prisma.academicYear.create({
                data: {
                  schoolId: other.id,
                  name: "2099-2100",
                  startDate: new Date("2099-09-01T00:00:00Z"),
                  endDate: new Date("2100-08-31T00:00:00Z"),
                },
              })
            ).id,
            name: "Term 1",
            sequence: 1,
            startDate: new Date("2099-09-01T00:00:00Z"),
            endDate: new Date("2099-12-20T00:00:00Z"),
          },
        })
      ).id,
      decisionTypeId: otherType.id,
      pointsAtDecision: 5,
      redLineAtDecision: 20,
      expelledStudent: false,
      decidedById: user.id,
    },
  });
  const notice = {
    schoolId: school.id,
    studentId: low.id,
    studentSchoolId: school.id,
    toPhone: "+250788000000",
    body: "ZZ-VERIFY decision notice",
    creditsCharged: 0,
    provider: SmsProviderKind.LOG,
    requestedById: user.id,
  };

  const sent = await prisma.smsMessage.create({
    data: { ...notice, disciplineDecisionId: decision.id, disciplineDecisionSchoolId: school.id },
  });
  ok("a text about a decision is kept, linked to it", sent.disciplineDecisionId === decision.id);

  const noCopy = await rejected(() =>
    prisma.smsMessage.create({ data: { ...notice, disciplineDecisionId: decision.id } }),
  );
  ok(
    "without the school copy it is refused",
    noCopy !== null && noCopy.includes("SmsMessage_disciplineDecision_pair_check"),
    noCopy ?? "accepted",
  );

  const wrongCopy = await rejected(() =>
    prisma.smsMessage.create({
      data: {
        ...notice,
        disciplineDecisionId: otherSchoolDecision.id,
        disciplineDecisionSchoolId: other.id,
      },
    }),
  );
  ok(
    "a copy naming another school is refused",
    wrongCopy !== null && wrongCopy.includes("SmsMessage_disciplineDecisionSchoolId_check"),
    wrongCopy ?? "accepted",
  );

  const crossDecision = await rejected(() =>
    prisma.smsMessage.create({
      data: {
        ...notice,
        disciplineDecisionId: otherSchoolDecision.id,
        disciplineDecisionSchoolId: school.id,
      },
    }),
  );
  ok(
    "another school's decision breaks the composite FK",
    crossDecision !== null && crossDecision.startsWith("P2003"),
    crossDecision ?? "accepted",
  );

  const record = await prisma.disciplineRecord.findFirstOrThrow({ where: { studentId: low.id } });
  const twoSubjects = await rejected(() =>
    prisma.smsMessage.create({
      data: {
        ...notice,
        disciplineDecisionId: decision.id,
        disciplineDecisionSchoolId: school.id,
        disciplineRecordId: record.id,
        disciplineRecordSchoolId: school.id,
      },
    }),
  );
  ok(
    "a text about a decision and a record at once is refused",
    twoSubjects !== null && twoSubjects.includes("SmsMessage_one_subject_check"),
    twoSubjects ?? "accepted",
  );
} finally {
  await cleanup();
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
