"use client";

/**
 * The browser's install prompt, kept for the Install app menu item.
 *
 * Chrome on Android and on computers fires `beforeinstallprompt` once, early,
 * when the site can be installed. It is caught as soon as the app loads (by
 * ServiceWorkerRegister, mounted in the root layout) and held here until the
 * person chooses Install app. Safari on iPhone has no such event: there the
 * person adds the site from the Share menu, so the item explains how.
 */

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export type InstallState = "prompt" | "ios" | "installed" | "unavailable";

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

export function captureInstallPrompt() {
  if (typeof window === "undefined") {
    return () => {};
  }

  const onPrompt = (event: Event) => {
    // Keep the browser's own mini-bar from appearing; the menu item offers it.
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    notify();
  };

  const onInstalled = () => {
    installed = true;
    deferred = null;
    notify();
  };

  window.addEventListener("beforeinstallprompt", onPrompt);
  window.addEventListener("appinstalled", onInstalled);

  return () => {
    window.removeEventListener("beforeinstallprompt", onPrompt);
    window.removeEventListener("appinstalled", onInstalled);
  };
}

export function subscribeInstallState(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // Safari on iPhone and iPad.
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function getInstallState(): InstallState {
  if (installed || isStandalone()) {
    return "installed";
  }

  if (deferred) {
    return "prompt";
  }

  return isIos() ? "ios" : "unavailable";
}

export function getServerInstallState(): InstallState {
  return "unavailable";
}

/** Shows the browser's install dialog. Resolves true when the person accepts. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred;

  if (!event) {
    return false;
  }

  deferred = null;
  await event.prompt();
  const choice = await event.userChoice;
  notify();

  return choice.outcome === "accepted";
}

/**
 * Empties the service worker's caches. Called on sign-out, so a shared phone
 * keeps nothing from the last person. Only public app files are ever cached,
 * but there is no reason to keep even those tied to a session that ended.
 */
export async function clearAppCaches() {
  if (typeof window === "undefined" || !("caches" in window)) {
    return;
  }

  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("psh-")).map((key) => caches.delete(key)));
  } catch {
    // A cache that cannot be cleared must never stop someone signing out.
  }
}
