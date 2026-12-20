import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Who is calling, for a request that came from the phone app.
 *
 * The mobile route wrapper (lib/mobile/route.ts) verifies the bearer token and
 * the phone session, then runs the handler inside `runAsMobileUser`. While it
 * runs, `getCurrentUser` (lib/authz.ts) takes the user from here instead of
 * from NextAuth's cookie, so every existing check (`getSchoolAccess`,
 * `getFeatureAccess`, the Server Actions themselves) works for the phone
 * unchanged. Nothing else ever sets it, so for the website it is always empty.
 */
export type MobileCaller = {
  userId: string;
  sessionId: string;
};

const storage = new AsyncLocalStorage<MobileCaller>();

export function runAsMobileUser<T>(caller: MobileCaller, fn: () => Promise<T>): Promise<T> {
  return storage.run(caller, fn);
}

export function currentMobileCaller(): MobileCaller | null {
  return storage.getStore() ?? null;
}
