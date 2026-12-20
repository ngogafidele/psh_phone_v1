import { creditRequestStatusLabel, SMS_STATUS_LABELS } from "@/lib/messaging/status-labels";
import { type TableSheet, toKigaliWallClock } from "@/lib/excel/workbook";
import { formatDateTime } from "@/lib/format";
import { SmsStatus } from "@/lib/generated/prisma/enums";
import type {
  BroadcastSummary,
  FailedDisciplineNotice,
  getBroadcast,
  WalletView,
} from "@/lib/queries/messaging";

type Broadcast = NonNullable<Awaited<ReturnType<typeof getBroadcast>>>;
type Recipient = Broadcast["recipients"][number];

/**
 * One broadcast's outcome per guardian — the delivery report a school hands
 * on when someone asks "did every parent get it?". A row per number, showing
 * its latest attempt, exactly as the broadcast page does.
 */
export function broadcastTable(
  broadcast: Broadcast,
  options: { generatedAt: Date },
): TableSheet<Recipient> {
  const tally = [SmsStatus.DELIVERED, SmsStatus.SENT, SmsStatus.PENDING, SmsStatus.FAILED]
    .filter((status) => broadcast.tally[status] > 0)
    .map((status) => `${SMS_STATUS_LABELS[status]} ${broadcast.tally[status]}`)
    .join(" · ");

  return {
    name: "Recipients",
    title: "Message Delivery",
    meta: [
      `Sent by ${broadcast.requestedBy} on ${formatDateTime(broadcast.createdAt)} to ${broadcast.recipients.length} ${broadcast.recipients.length === 1 ? "parent" : "parents"}`,
      tally || null,
      `Message: ${broadcast.body}`,
      `Generated ${formatDateTime(options.generatedAt)}. Times are Kigali time. "Accepted" means the provider took the message, not that it arrived.`,
    ],
    columns: [
      { header: "Student", width: 24, value: (r) => r.student.name },
      { header: "Student ID", width: 15, value: (r) => r.student.studentNumber, format: "text" },
      { header: "Parent 1", width: 22, value: (r) => r.student.parent1Name },
      { header: "Phone", width: 16, value: (r) => r.to, format: "text" },
      { header: "Status", width: 11, value: (r) => SMS_STATUS_LABELS[r.latest.status] },
      { header: "Attempts", width: 10, value: (r) => r.attempts, format: "integer" },
      { header: "Sent at", width: 17, value: (r) => toKigaliWallClock(r.latest.sentAt), format: "datetime" },
      { header: "Delivered at", width: 17, value: (r) => toKigaliWallClock(r.latest.deliveredAt), format: "datetime" },
      { header: "Failure reason", width: 36, value: (r) => r.latest.failureReason },
    ],
    rows: broadcast.recipients,
  };
}

/**
 * The Messaging page's history (2026-10-27): each message with how many
 * parents it reached, counted by their latest attempt, as the page counts.
 */
export function broadcastHistoryTable(
  broadcasts: BroadcastSummary[],
  options: { limited: boolean },
): TableSheet<BroadcastSummary> {
  return {
    // Not "History": Excel reserves that sheet name and ExcelJS refuses it,
    // which failed this download every time.
    name: "Message history",
    title: "Message History",
    meta: [
      options.limited ? `The ${broadcasts.length} most recent messages.` : null,
      "Each parent is counted by their latest attempt. Times are Kigali time.",
    ],
    columns: [
      { header: "Sent", width: 17, value: (b) => toKigaliWallClock(b.createdAt), format: "datetime" },
      { header: "By", width: 20, value: (b) => b.requestedBy },
      { header: "Message", width: 48, value: (b) => b.body },
      { header: "Parents", width: 9, value: (b) => b.recipients, format: "integer" },
      { header: "Delivered", width: 10, value: (b) => b.tally[SmsStatus.DELIVERED], format: "integer" },
      { header: "Accepted", width: 10, value: (b) => b.tally[SmsStatus.SENT], format: "integer" },
      { header: "Sending", width: 9, value: (b) => b.tally[SmsStatus.PENDING], format: "integer" },
      { header: "Failed", width: 8, value: (b) => b.tally[SmsStatus.FAILED], format: "integer" },
    ],
    rows: broadcasts,
    footnote: broadcasts.length === 0 ? "No messages sent yet." : null,
  };
}

/** Discipline texts whose latest attempt failed, as the Messaging page lists them. */
export function failedNoticesTable(
  notices: FailedDisciplineNotice[],
  options: { total: number },
): TableSheet<FailedDisciplineNotice> {
  return {
    name: "Failed discipline texts",
    title: "Failed Discipline Texts",
    meta: [
      options.total > notices.length ? `The ${notices.length} most recent of ${options.total}.` : null,
      "Texts to parents about a violation that did not reach them. A failed text is not charged.",
    ],
    columns: [
      { header: "Failed text", width: 17, value: (n) => toKigaliWallClock(n.createdAt), format: "datetime" },
      { header: "Student ID", width: 15, value: (n) => n.record.student.studentNumber, format: "text" },
      { header: "Student", width: 24, value: (n) => n.record.student.name },
      { header: "Violation", width: 24, value: (n) => n.record.violation },
      { header: "Incident date", width: 13, value: (n) => n.record.occurredAt, format: "date" },
      { header: "Sent to", width: 15, value: (n) => n.toPhone, format: "text" },
      { header: "Parent 1 now", width: 15, value: (n) => n.record.student.parent1Phone, format: "text" },
      { header: "Reason", width: 36, value: (n) => n.failureReason },
    ],
    rows: notices,
  };
}

type CreditRequest = WalletView["requests"][number];

/** The school's recent SMS requests and allocations, as the page lists them. */
export function creditRequestsTable(wallet: WalletView): TableSheet<CreditRequest> {
  return {
    name: "Message requests",
    title: "Message Requests",
    meta: [`${wallet.balance} SMS left in the wallet. The most recent requests and allocations.`],
    columns: [
      { header: "Date", width: 17, value: (r) => toKigaliWallClock(r.createdAt), format: "datetime" },
      { header: "By", width: 20, value: (r) => r.requestedBy.name },
      { header: "Asked", width: 9, value: (r) => (r.isAllocation ? null : r.requestedQuantity), format: "integer" },
      { header: "Granted", width: 9, value: (r) => r.approvedQuantity, format: "integer" },
      {
        header: "Status",
        width: 18,
        value: (r) => creditRequestStatusLabel(r.status, r.isAllocation, r.approvedQuantity),
      },
      { header: "Decided by", width: 20, value: (r) => (r.isAllocation ? null : r.decidedBy?.name ?? null) },
      {
        header: "Note",
        width: 34,
        value: (r) => (r.status === "PENDING" ? r.note : r.decisionNote ?? r.note),
      },
    ],
    rows: wallet.requests,
    footnote: wallet.requests.length === 0 ? "No requests yet." : null,
  };
}
