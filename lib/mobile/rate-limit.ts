// Relative imports only: also loaded by the unit tests under plain node.

/**
 * A small fixed-window limit on sign-in attempts, kept in memory.
 *
 * Production runs one Node process on one VPS, so memory is enough to slow a
 * password-guessing run against the phone sign-in. It is a speed bump, not a
 * wall: a restart empties it, and a second server would need a shared store.
 */
export type RateLimiter = {
  /** Records an attempt for `key`; true when it is still within the limit. */
  hit: (key: string, now?: number) => boolean;
  /** Forgets `key`, after a successful sign-in. */
  reset: (key: string) => void;
};

export function createRateLimiter({
  limit,
  windowMs,
  maxKeys = 10_000,
}: {
  limit: number;
  windowMs: number;
  maxKeys?: number;
}): RateLimiter {
  const windows = new Map<string, { start: number; count: number }>();

  return {
    hit(key, now = Date.now()) {
      const current = windows.get(key);

      if (!current || now - current.start >= windowMs) {
        // Keep memory bounded: drop the oldest entry when full.
        if (!current && windows.size >= maxKeys) {
          const oldest = windows.keys().next().value;

          if (oldest !== undefined) {
            windows.delete(oldest);
          }
        }

        windows.set(key, { start: now, count: 1 });
        return true;
      }

      current.count += 1;

      return current.count <= limit;
    },
    reset(key) {
      windows.delete(key);
    },
  };
}
