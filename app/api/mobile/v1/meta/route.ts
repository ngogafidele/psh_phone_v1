import { json } from "@/lib/mobile/route";

/**
 * What the phone app checks before anything else, with no sign-in: which API
 * version this server speaks and the oldest app version it still supports, so
 * an outdated app can ask its user to update instead of failing.
 */
export const MOBILE_API_VERSION = 1;
export const MIN_APP_VERSION = "1.0.0";

export async function GET() {
  return json({ ok: true, apiVersion: MOBILE_API_VERSION, minAppVersion: MIN_APP_VERSION });
}
