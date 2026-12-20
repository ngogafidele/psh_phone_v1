import type { PrismaClient } from "./generated/prisma/client.ts";
import { sweepLooseImages, type ImageStorage } from "./support-images.ts";
import { deleteExpiredMessages } from "./support-store.ts";

/**
 * Deletes support messages and their images for good once their 7 days are
 * over: when the server starts, then once a day (hourly until 2026-12-15;
 * each run wakes the database). The chat itself never depends on it, as every
 * read already leaves older messages out.
 */

const EVERY_MS = 24 * 60 * 60_000;

/** Production only, and never during a build. */
export function supportCleanupEnabled(env: Record<string, string | undefined>) {
  return env.NODE_ENV === "production" && env.NEXT_PHASE !== "phase-production-build";
}

export function startSupportCleanup(db: PrismaClient, storage: ImageStorage) {
  // On `globalThis`, as the delivery sweep does: one timer per server.
  const scope = globalThis as { __supportCleanup?: boolean };

  if (scope.__supportCleanup) return;
  scope.__supportCleanup = true;

  const run = async () => {
    try {
      const deleted = await deleteExpiredMessages(db);
      if (deleted > 0) console.info(`[support:cleanup] deleted ${deleted} messages older than 7 days`);

      const { failed } = await sweepLooseImages(db, storage);
      if (failed > 0) {
        console.error(`[support:cleanup] ${failed} images not deleted; trying again tomorrow`);
      }
    } catch (error) {
      console.error("[support:cleanup] failed", error);
    }
  };

  void run();
  setInterval(run, EVERY_MS).unref();
}
