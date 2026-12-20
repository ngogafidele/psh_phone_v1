import * as Device from "expo-device";
import { Platform } from "react-native";

import { API_BASE, APP_VERSION, REQUEST_TIMEOUT_MS } from "../config";
import { clearTokens, currentAccessToken, saveTokens, storedRefreshToken } from "./tokens";
import type { Me, TokenPair } from "./types";

/**
 * The one way the app talks to the server. It adds the access token, swaps the
 * refresh token for a new pair when the access token has run out, and turns
 * every failure into an `ApiError` with words a person can act on.
 */

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
  }
}

/** Thrown when the session has ended; the session provider then shows Sign in. */
export class SignedOutError extends ApiError {
  constructor(message = "Your session has ended. Sign in again.") {
    super(message, 401, "sign_in_again");
  }
}

const NO_CONNECTION = "Could not reach Prime School Hub. Check your mobile data or Wi-Fi and try again.";
const SAVE_UNCERTAIN =
  "The connection dropped before the server answered, so this may or may not have been saved. Check the list before trying again, so nothing is recorded twice.";

let onSignedOut: (() => void) | null = null;

/** The session provider registers here, to hear when the server ends the session. */
export function setSignedOutListener(listener: (() => void) | null) {
  onSignedOut = listener;
}

const headers = () => ({
  "Content-Type": "application/json",
  Accept: "application/json",
  "X-App-Version": APP_VERSION,
  "X-App-Platform": Platform.OS,
});

async function send(path: string, init: RequestInit, isWrite: boolean): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    return await fetch(`${API_BASE}${path}`, { ...init, signal: controller.signal });
  } catch {
    // A read can simply be tried again. A write may have reached the server
    // before the connection dropped, so the person is told to check first.
    throw new ApiError(isWrite ? SAVE_UNCERTAIN : NO_CONNECTION, 0, isWrite ? "uncertain" : "offline");
  } finally {
    clearTimeout(timer);
  }
}

async function readBody(response: Response): Promise<Record<string, unknown>> {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function errorFrom(response: Response, body: Record<string, unknown>) {
  const message =
    typeof body.error === "string"
      ? body.error
      : response.status >= 500
        ? "Something went wrong on the server. Try again in a moment."
        : "That could not be done.";

  return new ApiError(
    message,
    response.status,
    typeof body.code === "string" ? body.code : undefined,
    body.fieldErrors as Record<string, string[]> | undefined,
  );
}

let refreshing: Promise<string> | null = null;

/** A fresh access token, refreshing once even if several requests ask at the same time. */
async function freshAccessToken(): Promise<string> {
  const token = currentAccessToken();

  if (token) {
    return token;
  }

  refreshing ??= (async () => {
    const refreshToken = await storedRefreshToken();

    if (!refreshToken) {
      throw new SignedOutError();
    }

    const response = await send(
      "/auth/refresh",
      { method: "POST", headers: headers(), body: JSON.stringify({ refreshToken }) },
      false,
    );
    const body = await readBody(response);

    if (!response.ok) {
      if (response.status === 401) {
        await clearTokens();
        onSignedOut?.();
        throw new SignedOutError();
      }

      throw errorFrom(response, body);
    }

    const tokens = body as unknown as TokenPair;
    await saveTokens(tokens);

    return tokens.accessToken;
  })().finally(() => {
    refreshing = null;
  });

  return refreshing;
}

/** A current access token, refreshing it first when it has run out. For downloads. */
export function accessToken(): Promise<string> {
  return freshAccessToken();
}

/** The app's standard headers with the access token, for a request built elsewhere. */
export async function authorizedHeaders(): Promise<Record<string, string>> {
  const { "Content-Type": _json, ...rest } = headers();

  return { ...rest, Authorization: `Bearer ${await freshAccessToken()}` };
}

/**
 * Sends multipart form data (a file and fields), for the website's uploads:
 * a profile photo, a students or marks spreadsheet, a support picture.
 */
export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  const { "Content-Type": _json, ...rest } = headers();
  const token = await freshAccessToken();
  const response = await send(
    path,
    { method: "POST", headers: { ...rest, Authorization: `Bearer ${token}` }, body: form },
    true,
  );
  const body = await readBody(response);

  if (response.status === 401) {
    await clearTokens();
    onSignedOut?.();
    throw new SignedOutError();
  }

  if (!response.ok) {
    throw errorFrom(response, body);
  }

  return body as T;
}

export async function api<T>(path: string, options: { method?: "GET" | "POST"; body?: unknown } = {}): Promise<T> {
  const method = options.method ?? "GET";
  const isWrite = method !== "GET";
  const token = await freshAccessToken();

  const response = await send(
    path,
    {
      method,
      headers: { ...headers(), Authorization: `Bearer ${token}` },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    },
    isWrite,
  );
  const body = await readBody(response);

  if (response.status === 401) {
    await clearTokens();
    onSignedOut?.();
    throw new SignedOutError();
  }

  if (!response.ok) {
    throw errorFrom(response, body);
  }

  return body as T;
}

export async function signIn(identifier: string, password: string): Promise<Me> {
  const response = await send(
    "/auth/login",
    {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        identifier,
        password,
        deviceName: Device.modelName ?? null,
        platform: Platform.OS === "android" || Platform.OS === "ios" ? Platform.OS : null,
        appVersion: APP_VERSION,
      }),
    },
    false,
  );
  const body = await readBody(response);

  if (!response.ok) {
    throw errorFrom(response, body);
  }

  await saveTokens(body as unknown as TokenPair);

  return { user: body.user as Me["user"], schools: body.schools as Me["schools"] };
}

/** Ends this phone's session on the server (best effort) and forgets the tokens. */
export async function signOut() {
  try {
    // Refreshes first if the access token has run out, so the server's
    // session is really ended and not left open until it expires.
    const token = await freshAccessToken();

    await send("/auth/logout", { method: "POST", headers: { ...headers(), Authorization: `Bearer ${token}` } }, false);
  } catch {
    // Signing out on the phone must work even with no connection.
  } finally {
    await clearTokens();
  }
}
