import "server-only";

import { prisma } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  SmsCreditRequestStatus,
  SmsStatus,
  StudentStatus,
} from "@/lib/generated/prisma/enums";
import { BROADCAST_MAX_SELECTED } from "@/lib/messaging/recipients";
import { walletBalance } from "@/lib/messaging/wallet";
import { getAcademicContext } from "@/lib/queries/academic";
import { COUNTED_RECORDS } from "@/lib/queries/discipline";

/**
 * Reads for the Messaging feature. Every one takes the school the server
 * resolved and filters on it.
 *
 * A broadcast's outcome is always derived from its messages, never stored on
 * it: a guardian's status is their *latest* attempt, so a retry that went
 * through turns a failure into a success without anything being rewritten.
 */

export type StatusTally = Record<SmsStatus, number>;

const emptyTally = (): StatusTally => ({
  [SmsStatus.PENDING]: 0,
  [SmsStatus.SENT]: 0,
  [SmsStatus.DELIVERED]: 0,
  [SmsStatus.FAILED]: 0,
});

/**
 * How far back "failed" looks on Messaging (2026-11-03, decided with the
 * user): the Failed card, the export's failed figure and the Failed discipline
 * texts list show only messages whose latest attempt went out in the last 7
 * days. Older failures stay in the history, the broadcast pages and View SMS.
 */
export const FAILED_WINDOW_DAYS = 7;

export function failedWindowStart(now = new Date()) {
  return new Date(now.getTime() - FAILED_WINDOW_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Every SMS the school has sent, discipline notices included — each message
 * once, by its latest attempt (2026-11-03, decided with the user: a resend is
 * the same message). A text that failed and failed again is one failure; one
 * that failed and was then delivered counts as delivered. A message is its
 * subject: a discipline record, a permission, an account link, or one number
 * in a broadcast — the same "latest attempt" the broadcast pages use.
 *
 * `failedLastWeek` is the failed messages whose latest attempt went out within
 * `FAILED_WINDOW_DAYS`; `tally` is all-time.
 *
 * Texts about a deleted discipline record are left out (2026-11-11): a
 * deleted violation is gone from everything the school sees. The wallet
 * still counts what they cost.
 */
export async function getMessagingOverview(schoolId: string) {
  const since = failedWindowStart();
  const [byStatus, broadcasts] = await Promise.all([
    prisma.$queryRaw<{ status: SmsStatus; count: number; recent: number }[]>`
      SELECT
        status,
        COUNT(*)::int AS count,
        (COUNT(*) FILTER (WHERE "createdAt" >= ${since}))::int AS recent
      FROM (
        SELECT DISTINCT ON (subject) status, "createdAt"
        FROM (
          SELECT
            m.status,
            m."createdAt",
            m.id,
            COALESCE(
              'd' || m."disciplineRecordId",
              'p' || m."permissionId",
              'c' || m."disciplineDecisionId",
              'a' || m."accountLinkId",
              'b' || m."broadcastId" || ' ' || m."toPhone"
            ) AS subject
          FROM "SmsMessage" m
          LEFT JOIN "DisciplineRecord" d ON d.id = m."disciplineRecordId"
          WHERE m."schoolId" = ${schoolId} AND d."deletedAt" IS NULL
        ) AS attempts
        ORDER BY subject, "createdAt" DESC, id DESC
      ) AS latest
      GROUP BY status
    `,
    prisma.smsBroadcast.count({ where: { schoolId } }),
  ]);

  const tally = emptyTally();
  let failedLastWeek = 0;

  for (const row of byStatus) {
    tally[row.status] = row.count;
    if (row.status === SmsStatus.FAILED) failedLastWeek = row.recent;
  }

  return { broadcasts, tally, failedLastWeek };
}

/** Enough history for the page; older messages stay in the database. */
export const BROADCAST_HISTORY_LIMIT = 50;

export type BroadcastSummary = {
  id: string;
  body: string;
  createdAt: Date;
  requestedBy: string;
  recipients: number;
  tally: StatusTally;
};

export async function listBroadcasts(schoolId: string): Promise<BroadcastSummary[]> {
  const broadcasts = await prisma.smsBroadcast.findMany({
    where: { schoolId },
    orderBy: { createdAt: "desc" },
    take: BROADCAST_HISTORY_LIMIT,
    select: {
      id: true,
      body: true,
      createdAt: true,
      requestedBy: { select: { name: true } },
    },
  });

  if (broadcasts.length === 0) {
    return [];
  }

  // Latest attempt per guardian, counted per broadcast, in one round trip.
  // DISTINCT ON has no Prisma equivalent; the alternative is shipping every
  // attempt of fifty broadcasts here to be reduced in JavaScript.
  const rows = await prisma.$queryRaw<
    { broadcastId: string; status: SmsStatus; count: number }[]
  >`
    SELECT "broadcastId", status, count(*)::int AS count
    FROM (
      SELECT DISTINCT ON ("broadcastId", "toPhone") "broadcastId", status
      FROM "SmsMessage"
      WHERE "schoolId" = ${schoolId}
        AND "broadcastId" IN (${Prisma.join(broadcasts.map((entry) => entry.id))})
      ORDER BY "broadcastId", "toPhone", "createdAt" DESC
    ) AS latest
    GROUP BY "broadcastId", status
  `;

  const tallies = new Map<string, StatusTally>();

  for (const row of rows) {
    const tally = tallies.get(row.broadcastId) ?? emptyTally();
    tally[row.status] = row.count;
    tallies.set(row.broadcastId, tally);
  }

  return broadcasts.map((entry) => {
    const tally = tallies.get(entry.id) ?? emptyTally();

    return {
      id: entry.id,
      body: entry.body,
      createdAt: entry.createdAt,
      requestedBy: entry.requestedBy.name,
      recipients: Object.values(tally).reduce((sum, count) => sum + count, 0),
      tally,
    };
  });
}

export type BroadcastRecipient = {
  to: string;
  student: {
    id: string;
    name: string;
    studentNumber: string;
    parent1Name: string | null;
  };
  /** Newest attempt: what the guardian's status is. */
  latest: {
    id: string;
    status: SmsStatus;
    sentAt: Date | null;
    deliveredAt: Date | null;
    failureReason: string | null;
    providerStatus: string | null;
    providerMessageId: string | null;
  };
  attempts: number;
};

/** One broadcast with a row per guardian, or null if it is not this school's. */
export async function getBroadcast(schoolId: string, broadcastId: string) {
  const broadcast = await prisma.smsBroadcast.findFirst({
    where: { id: broadcastId, schoolId },
    select: {
      id: true,
      body: true,
      createdAt: true,
      requestedBy: { select: { name: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          toPhone: true,
          status: true,
          sentAt: true,
          deliveredAt: true,
          failureReason: true,
          providerStatus: true,
          providerMessageId: true,
          student: {
            select: {
              id: true,
              name: true,
              studentNumber: true,
              parent1Name: true,
            },
          },
        },
      },
    },
  });

  if (!broadcast) {
    return null;
  }

  const byPhone = new Map<string, BroadcastRecipient>();

  // Ascending, so each later attempt replaces the one before it.
  for (const { student, toPhone, ...message } of broadcast.messages) {
    // A broadcast message always has a student; only account links lack one.
    if (!student) continue;

    const previous = byPhone.get(toPhone);

    byPhone.set(toPhone, {
      to: toPhone,
      student: {
        id: student.id,
        name: student.name,
        studentNumber: student.studentNumber,
        parent1Name: student.parent1Name,
      },
      latest: message,
      attempts: (previous?.attempts ?? 0) + 1,
    });
  }

  const recipients = [...byPhone.values()].sort((a, b) =>
    a.student.name.localeCompare(b.student.name),
  );

  const tally = emptyTally();
  for (const recipient of recipients) tally[recipient.latest.status] += 1;

  return {
    id: broadcast.id,
    body: broadcast.body,
    createdAt: broadcast.createdAt,
    requestedBy: broadcast.requestedBy.name,
    recipients,
    tally,
  };
}

export type MessagingCandidate = {
  id: string;
  name: string;
  studentNumber: string;
  parent1Name: string | null;
  parent1Phone: string | null;
  classId: string | null;
  className: string | null;
};

/**
 * Everyone a message could be addressed to: active students with their
 * guardian and their class this academic year. Loaded whole so the picker can
 * filter and tick across classes without a round trip per keystroke; bounded
 * by `BROADCAST_MAX_SELECTED`, far above any one school's roll.
 */
export async function listMessagingCandidates(schoolId: string) {
  const { academicYear } = await getAcademicContext(schoolId);

  const [students, classes] = await Promise.all([
    prisma.student.findMany({
      where: { schoolId, status: StudentStatus.ACTIVE, deletedAt: null },
      orderBy: [{ name: "asc" }],
      take: BROADCAST_MAX_SELECTED,
      select: {
        id: true,
        name: true,
        studentNumber: true,
        parent1Name: true,
        parent1Phone: true,
        enrollments: {
          where: {
            isActive: true,
            ...(academicYear ? { academicYearId: academicYear.id } : {}),
          },
          select: { class: { select: { id: true, name: true } } },
          take: 1,
        },
      },
    }),
    prisma.physicalClass.findMany({
      where: {
        schoolId,
        ...(academicYear ? { academicYearId: academicYear.id } : {}),
      },
      orderBy: [{ level: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
  ]);

  const candidates: MessagingCandidate[] = students.map((student) => {
    const enrolment = student.enrollments[0]?.class ?? null;

    return {
      id: student.id,
      name: student.name,
      studentNumber: student.studentNumber,
      parent1Name: student.parent1Name,
      parent1Phone: student.parent1Phone,
      classId: enrolment?.id ?? null,
      className: enrolment?.name ?? null,
    };
  });

  return { candidates, classes };
}

/** The fields of a credit request, shared with the System Monitor's list (`lib/queries/sms-monitor.ts`). */
export const CREDIT_REQUEST_SELECT = {
  id: true,
  requestedQuantity: true,
  note: true,
  status: true,
  isAllocation: true,
  approvedQuantity: true,
  decisionNote: true,
  createdAt: true,
  decidedAt: true,
  requestedBy: { select: { name: true } },
  decidedBy: { select: { name: true } },
} as const;

/** Requests shown on the school's Messaging page. */
export const CREDIT_HISTORY_LIMIT = 10;

/** The school's wallet: what is left, the open request, and recent requests. */
export async function getWallet(schoolId: string) {
  const [summary, requests] = await Promise.all([
    walletBalance(prisma, schoolId),
    prisma.smsCreditRequest.findMany({
      where: { schoolId },
      orderBy: { createdAt: "desc" },
      take: CREDIT_HISTORY_LIMIT,
      select: CREDIT_REQUEST_SELECT,
    }),
  ]);

  // At most one can be pending (a partial unique index), and it is the newest.
  const pending =
    requests.find((request) => request.status === SmsCreditRequestStatus.PENDING) ?? null;

  return { ...summary, pending, requests };
}

export type WalletView = Awaited<ReturnType<typeof getWallet>>;

/** Shown, and sent again by one press, at most. */
export const FAILED_NOTICES_LIMIT = 100;

export type FailedDisciplineNotice = {
  /** The failed message. */
  id: string;
  toPhone: string;
  failureReason: string | null;
  createdAt: Date;
  record: {
    id: string;
    occurredAt: Date;
    violation: string;
    student: { id: string; name: string; studentNumber: string; parent1Phone: string | null };
  };
};

/**
 * Discipline texts whose latest attempt failed, newest first: the ones a
 * school can send again (2026-10-27). A record whose resend went through
 * drops out, as a broadcast's parent does. Deleted records and students are
 * left out.
 */
export async function listFailedDisciplineNotices(
  schoolId: string,
): Promise<{ notices: FailedDisciplineNotice[]; total: number }> {
  // Latest attempt per record, failed and sent within FAILED_WINDOW_DAYS.
  // DISTINCT ON has no Prisma equivalent.
  const latest = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM (
      SELECT DISTINCT ON ("disciplineRecordId") id, status, "createdAt"
      FROM "SmsMessage"
      WHERE "schoolId" = ${schoolId} AND "disciplineRecordId" IS NOT NULL
      ORDER BY "disciplineRecordId", "createdAt" DESC, id DESC
    ) AS latest
    WHERE status = 'FAILED' AND "createdAt" >= ${failedWindowStart()}
  `;

  if (latest.length === 0) {
    return { notices: [], total: 0 };
  }

  const where = {
    schoolId,
    id: { in: latest.map((row) => row.id) },
    disciplineRecord: { is: COUNTED_RECORDS },
  } satisfies Prisma.SmsMessageWhereInput;

  const [messages, total] = await Promise.all([
    prisma.smsMessage.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: FAILED_NOTICES_LIMIT,
      select: {
        id: true,
        toPhone: true,
        failureReason: true,
        createdAt: true,
        disciplineRecord: {
          select: {
            id: true,
            occurredAt: true,
            violation: { select: { name: true } },
            student: {
              select: { id: true, name: true, studentNumber: true, parent1Phone: true },
            },
          },
        },
      },
    }),
    prisma.smsMessage.count({ where }),
  ]);

  const notices = messages.flatMap(({ disciplineRecord: record, ...message }) =>
    record
      ? [
          {
            ...message,
            record: {
              id: record.id,
              occurredAt: record.occurredAt,
              violation: record.violation.name,
              student: record.student,
            },
          },
        ]
      : [],
  );

  return { notices, total };
}

