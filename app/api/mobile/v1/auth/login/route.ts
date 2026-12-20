import { verifyCredentials } from "@/lib/credentials";
import { createRateLimiter } from "@/lib/mobile/rate-limit";
import { clientAddress, failure, json, mobileSecret, notConfigured, readJson } from "@/lib/mobile/route";
import { openMobileSession } from "@/lib/mobile/sessions";
import { describeUser } from "@/lib/mobile/users";

/**
 * Phone sign-in: the same username-or-email and password check as the website
 * (lib/credentials.ts). Answers with an access token, a refresh token, who the
 * user is and the schools they may open.
 */

// 10 tries per 15 minutes for one address, and for one sign-in name.
const byAddress = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });
const byName = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 });

const WRONG = "That username or email and password do not match an active account.";

export async function POST(request: Request) {
  const secret = mobileSecret();

  if (!secret) {
    return notConfigured();
  }

  const body = await readJson(request);

  if (!body) {
    return failure(400, "Enter your username or email and your password.");
  }

  const identifier = typeof body.identifier === "string" ? body.identifier.trim().toLowerCase() : "";
  const address = clientAddress(request);

  if (!byAddress.hit(address) || (identifier && !byName.hit(identifier))) {
    return failure(429, "Too many sign-in attempts. Wait 15 minutes, then try again.", { code: "rate_limited" });
  }

  const user = await verifyCredentials({ identifier: body.identifier, password: body.password });

  if (!user) {
    return failure(401, WRONG, { code: "wrong_credentials" });
  }

  // The website walks a temporary password through /change-password; the
  // phone app has no such screen yet, so it sends the person there.
  if (user.mustChangePassword) {
    return failure(
      403,
      "Your account still has the temporary password it was given. Choose your own password on the Prime School Hub website, then sign in here.",
      { code: "password_change_required" },
    );
  }

  byName.reset(identifier);

  const platform = body.platform === "android" || body.platform === "ios" ? body.platform : null;
  const tokens = await openMobileSession(
    user.id,
    {
      deviceName: typeof body.deviceName === "string" ? body.deviceName : null,
      platform,
      appVersion: typeof body.appVersion === "string" ? body.appVersion : null,
    },
    secret,
  );

  return json({ ok: true, ...tokens, ...(await describeUser(user.id)) });
}
