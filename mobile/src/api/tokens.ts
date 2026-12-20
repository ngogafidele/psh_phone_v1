import * as SecureStore from "expo-secure-store";

import type { TokenPair } from "./types";

/**
 * Where the tokens live. The refresh token is kept in the phone's secure
 * storage (the Android Keystore), so the person stays signed in between
 * launches. The access token is only ever in memory. Nothing about students or
 * parents is stored on the phone.
 */

const REFRESH_KEY = "psh.refreshToken";
const SCHOOL_KEY = "psh.schoolId";

let accessToken: string | null = null;
let accessExpiresAt = 0;

export function currentAccessToken(now = Date.now()): string | null {
  // Treat a token as spent a minute early, so it never expires mid-request.
  return accessToken && accessExpiresAt - 60_000 > now ? accessToken : null;
}

export async function saveTokens(tokens: TokenPair) {
  accessToken = tokens.accessToken;
  accessExpiresAt = Date.parse(tokens.accessTokenExpiresAt);
  await SecureStore.setItemAsync(REFRESH_KEY, tokens.refreshToken);
}

export function storedRefreshToken() {
  return SecureStore.getItemAsync(REFRESH_KEY);
}

export async function clearTokens() {
  accessToken = null;
  accessExpiresAt = 0;
  await SecureStore.deleteItemAsync(REFRESH_KEY);
  await SecureStore.deleteItemAsync(SCHOOL_KEY);
}

export function storedSchoolId() {
  return SecureStore.getItemAsync(SCHOOL_KEY);
}

export function saveSchoolId(schoolId: string) {
  return SecureStore.setItemAsync(SCHOOL_KEY, schoolId);
}
