import * as Sentry from "@sentry/nextjs";

import {
  SENTRY_DATA_COLLECTION,
  scrubBreadcrumb,
  scrubEvent,
  scrubSpan,
} from "@/lib/sentry-scrub";

/**
 * Sentry in the browser. Off unless NEXT_PUBLIC_SENTRY_DSN was set when the
 * app was built. No Session Replay: the screens are full of students' records.
 * What leaves is cleaned by `lib/sentry-scrub.ts`, as on the server.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || "development",
  dataCollection: SENTRY_DATA_COLLECTION,
  tracesSampleRate: 0.05,
  beforeSend: scrubEvent,
  beforeSendSpan: scrubSpan,
  beforeBreadcrumb: scrubBreadcrumb,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
