/** The product's name, wherever the app names itself rather than a school. */
export const APP_NAME = "Prime School Hub";

/** The company that owns and operates the product. */
export const COMPANY_NAME = "Prime Systems Hub";

/// Every student begins every term with this many discipline points.
/// A term score is always derived as STARTING_POINTS - sum(pointsDeducted),
/// never stored as a running total.
export const DISCIPLINE_STARTING_POINTS = 40;

/**
 * How long Prisma may wait for a connection before starting an interactive
 * transaction (`maxWait`), and how long the transaction may then run
 * (`timeout`).
 *
 * Prisma's defaults — 2s and 5s — assume a database on the same continent. A
 * transaction against a pooled Neon endpoint over a long-haul link costs a
 * BEGIN, the work, and a COMMIT, each a full round trip; and when the pool has
 * to open a fresh connection it pays a TLS and auth handshake on top. Measured
 * against this project's endpoint, a trivial single-statement transaction takes
 * 1.7s–6.7s, and the tail after a failed write — which destroys the pooled
 * connection and forces a reconnect — runs past 15s.
 *
 * These are ceilings, not expected durations. Exceeding `maxWait` aborts the
 * operation outright with P2028, so the budget is deliberately generous; it is
 * still tight enough to surface a genuinely stuck transaction rather than
 * hanging forever.
 */
export const TRANSACTION_OPTIONS = {
  maxWait: 45_000,
  timeout: 60_000,
} as const;

/** Where emails about Support messages waiting for an answer go (the user's choice, 2026-12-14). */
export const SUPPORT_ALERT_EMAIL = "mngogafidele@gmail.com";
