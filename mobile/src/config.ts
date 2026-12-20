import Constants from "expo-constants";

/**
 * Where the app finds the Prime School Hub server.
 *
 * Release builds use `extra.apiUrl` from app.json (https://primeschoolhub.com).
 * For testing against the testing deployment or a computer on the same Wi-Fi,
 * start Expo with EXPO_PUBLIC_API_URL set, for example:
 *
 *   EXPO_PUBLIC_API_URL=http://192.168.1.20:3000 npx expo start
 */
const fromEnv = process.env.EXPO_PUBLIC_API_URL;
const fromConfig = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl;

export const API_URL = (fromEnv || fromConfig || "https://primeschoolhub.com").replace(/\/+$/, "");
export const API_BASE = `${API_URL}/api/mobile/v1`;

export const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";

/** How long a request may take before the app gives up and says so. */
export const REQUEST_TIMEOUT_MS = 20_000;
