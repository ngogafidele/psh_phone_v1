// Relative rather than the "@/" alias so this pure module can also be imported
// by the verification scripts, which run under plain node.
import { normaliseRwandanPhone } from "./provider.ts";

/**
 * Who a broadcast actually reaches, given the students someone ticked.
 *
 * The same rules run twice: in the browser, so the person composing sees the
 * real count before sending, and again in the Server Action on students it
 * re-loaded itself — the browser's answer is a preview, never the list.
 *
 * A number is texted once. Siblings usually share a guardian, and three copies
 * of one notice to one parent costs three times as much and reads as a fault.
 * Numbers are compared after normalising, so "0788 123 456" and
 * "+250788123456" are recognised as the same phone.
 */

/**
 * Per send. SwiftQom takes one number per request and documents 1,000
 * requests an hour for the whole account, delivery checks included — one
 * message must not be able to spend all of it.
 */
export const BROADCAST_MAX_RECIPIENTS = 500;

/**
 * Students that may be ticked in one request. Larger than the recipient cap
 * because siblings and missing numbers fall away; only a bound on the payload.
 */
export const BROADCAST_MAX_SELECTED = 5000;

export type RecipientCandidate = {
  id: string;
  parent1Phone: string | null;
};

export type PlannedRecipient<T extends RecipientCandidate> = {
  /** E.164. */
  to: string;
  /** The student whose record the number came from — the message row's student. */
  student: T;
  /** Other selected students with the same number, covered by this one message. */
  alsoCovers: T[];
};

export type RecipientPlan<T extends RecipientCandidate> = {
  recipients: PlannedRecipient<T>[];
  noNumber: T[];
  invalidNumber: T[];
};

/** Keeps the order it was given, so the first student listed owns a shared number. */
export function planRecipients<T extends RecipientCandidate>(
  students: readonly T[],
): RecipientPlan<T> {
  const byPhone = new Map<string, PlannedRecipient<T>>();
  const noNumber: T[] = [];
  const invalidNumber: T[] = [];
  const seen = new Set<string>();

  for (const student of students) {
    // A student ticked twice (or sent twice by a crafted request) counts once.
    if (seen.has(student.id)) continue;
    seen.add(student.id);

    const raw = student.parent1Phone?.trim();

    if (!raw) {
      noNumber.push(student);
      continue;
    }

    const to = normaliseRwandanPhone(raw);

    if (!to) {
      invalidNumber.push(student);
      continue;
    }

    const existing = byPhone.get(to);

    if (existing) {
      existing.alsoCovers.push(student);
    } else {
      byPhone.set(to, { to, student, alsoCovers: [] });
    }
  }

  return { recipients: [...byPhone.values()], noNumber, invalidNumber };
}
