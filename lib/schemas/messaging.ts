import { z } from "zod";

// Relative rather than the "@/" alias so this pure-validation module can also
// be imported by the verification script, which runs under plain node.
import { BROADCAST_MAX_SELECTED } from "../messaging/recipients.ts";
import {
  BROADCAST_MAX_SEGMENTS,
  composeBroadcast,
  smsSegments,
} from "../messaging/templates.ts";

/**
 * Shared by the compose screen and `sendBroadcastAction`.
 *
 * Only the wording and the ticked students cross from the browser. Who that
 * reaches — numbers, de-duplication, the recipient cap — is worked out again
 * on the server from students it loads itself.
 */

/**
 * The sender's number is appended to the message (2026-10-30), so it counts
 * toward the length limit: the server builds this with the number it found.
 */
export const broadcastSchemaFor = (contactPhone: string | null) =>
  z.object({
    body: z
      .string()
      .transform((body) => composeBroadcast(body, contactPhone))
      .refine((body) => body.length > 0, "Write the message first.")
      .refine(
        (body) => (smsSegments(body) ?? Infinity) <= BROADCAST_MAX_SEGMENTS,
        `Keep the message to ${BROADCAST_MAX_SEGMENTS} SMS or fewer.`,
      ),
    studentIds: z
      .array(z.string().trim().min(1))
      .min(1, "Choose at least one student's parent.")
      .max(BROADCAST_MAX_SELECTED, "That is more students than one message can cover."),
  });

/** With no number: the shape and every other rule. */
export const broadcastSchema = broadcastSchemaFor(null);

export type BroadcastInput = z.input<typeof broadcastSchema>;

/** Per request: a ceiling against a typo, not a policy. */
export const CREDIT_REQUEST_MAX = 100_000;

const quantity = (label: string) =>
  z.coerce
    .number({ message: `Enter ${label}.` })
    .int("Enter a whole number of SMS.")
    .min(1, `Enter ${label}.`)
    .max(CREDIT_REQUEST_MAX, `At most ${CREDIT_REQUEST_MAX.toLocaleString("en-GB")} SMS at a time.`);

const note = z
  .string()
  .trim()
  .max(300, "Keep it under 300 characters.")
  .optional()
  .transform((value) => (value ? value : undefined));

/** A school asking for SMS for its wallet. */
export const creditRequestSchema = z.object({
  quantity: quantity("how many SMS the school needs"),
  note,
});

export type CreditRequestInput = z.infer<typeof creditRequestSchema>;

/** A System Monitor putting SMS in a school's wallet without being asked. */
export const creditAllocationSchema = z.object({
  schoolId: z.string().trim().min(1, "Choose a school."),
  quantity: quantity("how many SMS to allocate"),
  note,
});

export type CreditAllocationInput = z.infer<typeof creditAllocationSchema>;

/**
 * A System Monitor taking unused SMS back. The reason is required: the school
 * reads it in its history, and SMS disappearing unexplained is a support call.
 */
export const creditReductionSchema = z.object({
  schoolId: z.string().trim().min(1, "Choose a school."),
  quantity: quantity("how many SMS to take back"),
  note: z
    .string()
    .trim()
    .min(1, "Say why — the school will see it.")
    .max(300, "Keep it under 300 characters."),
});

export type CreditReductionInput = z.infer<typeof creditReductionSchema>;

/**
 * A System Monitor's decision. Approving may grant a different amount from
 * the one asked; rejecting needs a reason, because the school will read it.
 */
export const creditDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    requestId: z.string().trim().min(1),
    decision: z.literal("approve"),
    approvedQuantity: quantity("how many SMS to grant"),
    decisionNote: note,
  }),
  z.object({
    requestId: z.string().trim().min(1),
    decision: z.literal("reject"),
    decisionNote: z
      .string()
      .trim()
      .min(1, "Say why, so the school knows what to do next.")
      .max(300, "Keep it under 300 characters."),
  }),
]);

export type CreditDecisionInput = z.infer<typeof creditDecisionSchema>;
