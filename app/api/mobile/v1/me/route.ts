import { json, withMobileAuth } from "@/lib/mobile/route";
import { describeUser } from "@/lib/mobile/users";

/** Who is signed in on this phone, and each school with its role and features. */
export const GET = withMobileAuth(async (_request, { caller }) => {
  return json({ ok: true, ...(await describeUser(caller.userId)) });
});
