import "server-only";

import { currentMobileCaller, runAsMobileUser, type MobileCaller } from "@/lib/mobile/context";
import { findOpenMobileSession } from "@/lib/mobile/sessions";
import { bearerToken, usableSecret, verifyAccessToken } from "@/lib/mobile/tokens";

/**
 * Shared plumbing for the phone app's routes under /api/mobile/v1.
 *
 * Every response is JSON and never cached. Errors use the website's plain
 * wording. A school the caller may not reach, a feature switched off there, or
 * another school's record is a 404, never a 403, exactly as on the website.
 */

export const NOT_FOUND = "That was not found, or it is not available to your account.";
export const SIGN_IN_AGAIN = "Your session has ended. Sign in again.";

const NO_STORE = { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" };

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: NO_STORE });
}

export function failure(
  status: number,
  error: string,
  extra: { code?: string; fieldErrors?: Record<string, string[]> } = {},
) {
  return json({ ok: false, error, ...extra }, status);
}

export const notFound = () => failure(404, NOT_FOUND, { code: "not_found" });

/** The signing secret, or null when the phone API is not set up on this server. */
export function mobileSecret(): string | null {
  return usableSecret(process.env.MOBILE_TOKEN_SECRET);
}

export const notConfigured = () =>
  failure(503, "The phone app is not switched on for this server yet.", { code: "not_configured" });

/** Reads a JSON object body of at most `maxBytes`, or null. */
export async function readJson(request: Request, maxBytes = 16 * 1024): Promise<Record<string, unknown> | null> {
  const declared = Number(request.headers.get("content-length") ?? 0);

  if (declared > maxBytes) {
    return null;
  }

  try {
    const text = await request.text();

    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      return null;
    }

    const value: unknown = JSON.parse(text);

    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * The FormData a website form would have sent, from a JSON body, so a route
 * can hand it to the existing Server Action. Only the named keys are copied;
 * booleans become "true"/"false" and numbers their decimal text.
 */
export function formDataFrom(body: Record<string, unknown>, keys: readonly string[]): FormData {
  const form = new FormData();

  for (const key of keys) {
    const value = body[key];

    if (typeof value === "string") {
      form.set(key, value);
    } else if (typeof value === "number" && Number.isFinite(value)) {
      form.set(key, String(value));
    } else if (typeof value === "boolean") {
      form.set(key, value ? "true" : "false");
    }
  }

  return form;
}

/**
 * A Server Action's denial message. The actions answer a refused school with
 * this text; a route that sees it answers 404, like the website's pages.
 */
export const ACTION_DENIAL = "You do not have access to this school.";

type Handler<P> = (request: Request, context: { params: P; caller: MobileCaller }) => Promise<Response>;

/**
 * Wraps a route that needs a signed-in phone. It checks the bearer token and
 * that its phone session is still open, then runs the handler with the caller
 * set (lib/mobile/context.ts), so `getCurrentUser` and everything built on it
 * see this user. Any failure is a 401 asking the app to sign in again.
 */
export function withMobileAuth<P>(handler: Handler<P>) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    const secret = mobileSecret();

    if (!secret) {
      return notConfigured();
    }

    const token = bearerToken(request.headers.get("authorization"));
    const claims = token ? verifyAccessToken(token, secret) : null;

    if (!claims) {
      return failure(401, SIGN_IN_AGAIN, { code: "sign_in_again" });
    }

    const session = await findOpenMobileSession(claims.sid, claims.sub);

    if (!session) {
      return failure(401, SIGN_IN_AGAIN, { code: "sign_in_again" });
    }

    const caller = { userId: session.userId, sessionId: session.id };
    const params = await context.params;

    return runAsMobileUser(caller, async () => {
      try {
        return await handler(request, { params, caller });
      } catch (error) {
        // notFound() and redirect() from shared code throw special errors;
        // to a phone both simply mean "not available".
        if (isNavigationError(error)) {
          return notFound();
        }

        throw error;
      }
    });
  };
}

function isNavigationError(error: unknown) {
  const digest = (error as { digest?: unknown } | null)?.digest;

  return typeof digest === "string" && (digest.startsWith("NEXT_HTTP_ERROR_FALLBACK") || digest.startsWith("NEXT_REDIRECT"));
}

/** For code that must know it runs for a phone (none needs to yet). */
export { currentMobileCaller };

/**
 * The caller's IP address, for the sign-in limit. Nginx (DEPLOYMENT.md) sends
 * `X-Forwarded-For $proxy_add_x_forwarded_for`, which APPENDS the address it
 * saw: the last entry is the one Nginx vouches for, while earlier entries are
 * whatever the caller chose to send. Vercel sets a single entry.
 */
export function clientAddress(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  const last = forwarded?.split(",").map((part) => part.trim()).filter(Boolean).pop();

  return last ?? request.headers.get("x-real-ip")?.trim() ?? "unknown";
}

/** A Date as an ISO string, or null. */
export const iso = (value: Date | null | undefined) => (value ? value.toISOString() : null);
