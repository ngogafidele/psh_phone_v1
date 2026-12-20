import type { init } from "@sentry/nextjs";

/**
 * What leaves for Sentry, cleaned the same way on the server and in the
 * browser (`sentry.server.config.ts`, `instrumentation-client.ts`).
 *
 * The app holds children's records and parents' phone numbers, so an error
 * report carries no request body, cookie, header or query string, and no name,
 * email or phone: the user is an id and a role (`getCurrentUser` in
 * `lib/authz.ts`). Two of the app's own addresses hold secrets in their path —
 * a live account link (`/set-password/<token>`) and the Pindo webhook
 * (`/api/webhooks/pindo/<secret>`) — and are replaced wherever a URL can
 * appear: the request, breadcrumbs, messages and spans.
 */

// The SDK's option types, taken from `init` itself: @sentry/nextjs does not
// export them all by name, and this way they follow the SDK's upgrades.
type SentryOptions = NonNullable<Parameters<typeof init>[0]>;
export type SentryErrorEvent = Parameters<NonNullable<SentryOptions["beforeSend"]>>[0];
export type SentrySpan = Parameters<NonNullable<SentryOptions["beforeSendSpan"]>>[0];
export type SentryBreadcrumb = Parameters<NonNullable<SentryOptions["beforeBreadcrumb"]>>[0];
type SentryDataCollection = NonNullable<SentryOptions["dataCollection"]>;

/**
 * Since v11 the SDK collects by default request and response bodies, headers,
 * cookies, query strings, database query parameters and the values of local
 * variables in stack frames. None of it is wanted here: every kind is off.
 */
export const SENTRY_DATA_COLLECTION: SentryDataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
};

const SECRET_PATHS: ReadonlyArray<[RegExp, string]> = [
  [/\/set-password\/[^/?#\s"']+/g, "/set-password/[token]"],
  [/\/api\/webhooks\/pindo\/[^/?#\s"']+/g, "/api/webhooks/pindo/[secret]"],
];

/** Rwandan mobiles as written in the app and by the SMS providers: 07…, 2507…, +2507…. */
const PHONE = /(?<!\d)(?:\+?250|0)7\d{8}(?!\d)/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** A query string after a path ("GET /students/list?q=Uwase"); search boxes put names there. */
const PATH_QUERY = /(\/[^\s?#"']*)\?[^\s#"']*/g;

export function scrubText(text: string): string {
  let result = text.replace(PATH_QUERY, "$1");
  for (const [pattern, replacement] of SECRET_PATHS) {
    result = result.replace(pattern, replacement);
  }
  return result.replace(PHONE, "[phone]").replace(EMAIL, "[email]");
}

/** A URL without its query string or fragment, with secrets and contact details replaced. */
export function scrubUrl(url: string): string {
  return scrubText(url.replace(/[?#][\s\S]*$/, ""));
}

const MAX_DEPTH = 6;

/** Every string inside a value, scrubbed; URLs also lose their query strings. */
function scrubValue(value: unknown, depth = 0): unknown {
  if (typeof value === "string") {
    return /^https?:\/\/|^\//.test(value) ? scrubUrl(value) : scrubText(value);
  }
  if (depth >= MAX_DEPTH || value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubValue(item, depth + 1));
  }
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    result[key] = scrubValue(item, depth + 1);
  }
  return result;
}

function scrubRecord<T>(record: T): T {
  return record ? (scrubValue(record) as T) : record;
}

export function scrubEvent(event: SentryErrorEvent): SentryErrorEvent {
  if (event.request) {
    event.request = {
      method: event.request.method,
      url: event.request.url ? scrubUrl(event.request.url) : undefined,
    };
  }

  // Only the id set by getCurrentUser; nothing the SDK may have added.
  event.user = event.user?.id ? { id: event.user.id } : undefined;

  if (event.message) event.message = scrubText(event.message);
  if (event.transaction) event.transaction = scrubText(event.transaction);

  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value);
  }

  event.breadcrumbs = event.breadcrumbs?.map(scrubBreadcrumb);
  event.extra = scrubRecord(event.extra);
  event.contexts = scrubRecord(event.contexts);
  event.tags = scrubRecord(event.tags);

  return event;
}

export function scrubBreadcrumb(breadcrumb: SentryBreadcrumb): SentryBreadcrumb {
  if (breadcrumb.message) breadcrumb.message = scrubText(breadcrumb.message);
  breadcrumb.data = scrubRecord(breadcrumb.data);
  return breadcrumb;
}

export function scrubSpan(span: SentrySpan): SentrySpan {
  span.name = scrubText(span.name);
  span.attributes = scrubRecord(span.attributes);
  return span;
}
