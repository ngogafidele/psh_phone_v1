import { failure, json, mobileSecret, notConfigured, readJson, SIGN_IN_AGAIN } from "@/lib/mobile/route";
import { refreshMobileSession } from "@/lib/mobile/sessions";

/** Swaps the phone's refresh token for a new pair; the old one stops working. */
export async function POST(request: Request) {
  const secret = mobileSecret();

  if (!secret) {
    return notConfigured();
  }

  const body = await readJson(request);
  const refreshToken = typeof body?.refreshToken === "string" ? body.refreshToken : null;

  if (!refreshToken) {
    return failure(401, SIGN_IN_AGAIN, { code: "sign_in_again" });
  }

  const outcome = await refreshMobileSession(refreshToken, secret);

  if (!outcome.ok) {
    return failure(401, SIGN_IN_AGAIN, { code: "sign_in_again" });
  }

  return json({ ok: true, ...outcome.tokens });
}
