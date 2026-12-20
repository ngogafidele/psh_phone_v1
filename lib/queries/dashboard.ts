import "server-only";

import { prisma } from "@/lib/db";
import { SmsStatus, StaffStatus, StudentStatus } from "@/lib/generated/prisma/enums";
import { walletBalance } from "@/lib/messaging/wallet";
import { getAcademicContext } from "@/lib/queries/academic";

/**
 * Headline counts for the school dashboard's feature cards.
 *
 * Counts only — the Discipline average is derived in the discipline module so
 * the 40-point arithmetic lives in exactly one place.
 */

export type DashboardStats = {
  students: number;
  classes: number;
  staff: number;
  violations: number;
  disciplineRecordsThisTerm: number;
  /** Accepted by the provider during the current term, any kind of message. */
  smsSentThisTerm: number;
  /** SMS left in the school's message wallet. */
  smsWallet: number;
  /** Subjects currently offered. */
  subjects: number;
};

export async function getDashboardStats(
  schoolId: string,
): Promise<DashboardStats> {
  const { academicYear, term } = await getAcademicContext(schoolId);

  const [
    students,
    classes,
    staff,
    violations,
    disciplineRecordsThisTerm,
    smsSentThisTerm,
    wallet,
    subjects,
  ] = await Promise.all([
    prisma.student.count({
      where: { schoolId, status: StudentStatus.ACTIVE, deletedAt: null },
    }),

    prisma.physicalClass.count({
      where: {
        schoolId,
        ...(academicYear ? { academicYearId: academicYear.id } : {}),
      },
    }),

    // Currently employed only, matching the Staff directory headcount.
    prisma.staffMember.count({
      where: {
        schoolId,
        deletedAt: null,
        status: {
          in: [StaffStatus.ACTIVE, StaffStatus.ON_LEAVE, StaffStatus.SUSPENDED],
        },
      },
    }),

    prisma.violation.count({ where: { schoolId, isActive: true } }),

    term
      ? prisma.disciplineRecord.count({
          where: { schoolId, termId: term.id, deletedAt: null, student: { deletedAt: null } },
        })
      : Promise.resolve(0),

    // A term's endDate is its last day, so the window runs to the day after.
    term
      ? prisma.smsMessage.count({
          where: {
            schoolId,
            status: { in: [SmsStatus.SENT, SmsStatus.DELIVERED] },
            sentAt: {
              gte: term.startDate,
              lt: new Date(term.endDate.getTime() + 24 * 60 * 60 * 1000),
            },
          },
        })
      : Promise.resolve(0),

    walletBalance(prisma, schoolId),

    prisma.subject.count({ where: { schoolId, isActive: true } }),
  ]);

  return {
    students,
    classes,
    staff,
    violations,
    disciplineRecordsThisTerm,
    smsSentThisTerm,
    smsWallet: wallet.balance,
    subjects,
  };
}
