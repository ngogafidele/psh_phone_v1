import * as Sentry from "@sentry/nextjs";

import { reportConsoleErrors } from "@/lib/sentry-console";
import {
  SENTRY_DATA_COLLECTION,
  scrubBreadcrumb,
  scrubEvent,
  scrubSpan,
} from "@/lib/sentry-scrub";

/**
 * Sentry on the server, loaded by `instrumentation.ts`. Off unless
 * NEXT_PUBLIC_SENTRY_DSN is set, so a development PC sends nothing; each
 * server sets it with its environment (production or testing) and builds.
 * What leaves is cleaned by `lib/sentry-scrub.ts`.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || "development",
  dataCollection: SENTRY_DATA_COLLECTION,
  tracesSampleRate: 0.1,
  beforeSend: scrubEvent,
  beforeSendSpan: scrubSpan,
  beforeBreadcrumb: scrubBreadcrumb,
});

// Caught-and-logged failures (the SMS sweep, broadcasts, webhooks, uploads,
// emails) are reported too; see lib/sentry-console.ts for why not Sentry's
// own console integration.
if (dsn) {
  reportConsoleErrors(Sentry);
}
