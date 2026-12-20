// Relative imports, so the unit tests can load it under plain node.
import { normaliseRwandanPhone } from "./provider.ts";

/** What texting a class's parents would send, counted before anything is. */
export type ClassSmsPlan = {
  /** One SMS to Parent 1 of each student ticked who has a mobile number. */
  messages: number;
  /** Students ticked whose Parent 1 has no number this can text. */
  withoutNumber: number;
  /** SMS in the school's wallet now. */
  balance: number;
};

/** A Parent 1 number a discipline text can go to, as sending decides it. */
export function canBeTexted(parent1Phone: string | null) {
  return Boolean(parent1Phone && normaliseRwandanPhone(parent1Phone));
}

/**
 * The number of SMS a violation recorded for a whole class would send
 * (2026-11-12): one per student ticked, as a discipline text is always one
 * SMS, and none for a student whose Parent 1 has no Rwandan mobile on file.
 * A number two students share is texted once for each: each text is about
 * one student. This is the figure the sender is shown and must agree to.
 */
export function planClassSms(parent1Phones: (string | null)[], balance: number): ClassSmsPlan {
  const messages = parent1Phones.filter(canBeTexted).length;

  return { messages, withoutNumber: parent1Phones.length - messages, balance };
}

/** True when `confirmed` is the count the sender was shown, made again now. */
export function agreedToClassSms(plan: ClassSmsPlan, confirmed: string | undefined) {
  return confirmed === String(plan.messages);
}
