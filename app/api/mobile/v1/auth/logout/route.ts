import { json, withMobileAuth } from "@/lib/mobile/route";
import { revokeMobileSession } from "@/lib/mobile/sessions";

/** Ends this phone's session. Its tokens stop working at once. */
export const POST = withMobileAuth(async (_request, { caller }) => {
  await revokeMobileSession(caller.sessionId, "signed_out");

  return json({ ok: true });
});
