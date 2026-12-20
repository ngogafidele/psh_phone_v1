// Relative imports, and the database client and storage passed in, so that
// `prisma/verify-support.mts` runs these under plain node.
import { randomBytes } from "node:crypto";

import type { PrismaClient } from "./generated/prisma/client.ts";
import { detectPhotoType, PHOTO_ROOT_FOLDER, type PhotoType } from "./photos.ts";
import { SUPPORT_IMAGE_MAX_BYTES, SUPPORT_MAX_IMAGES } from "./support.ts";
import { liveMessagesWhere, type ChatKey } from "./support-store.ts";

/**
 * The images of support messages. A `SupportImage` row with no message is a
 * file to delete: see the model. Nothing here decides who may call it.
 */

export type ImageStorage = {
  upload(
    publicId: string,
    bytes: Uint8Array,
    type: PhotoType,
  ): Promise<{ ok: true } | { ok: false; error: string }>;
  /** True once the file is gone. */
  remove(publicId: string): Promise<boolean>;
};

export type CheckedImage = { bytes: Uint8Array; type: PhotoType };

/** The bytes are checked, not the file's name or the type the browser gave. */
export function checkSupportImages(
  files: readonly Uint8Array[],
): { ok: true; images: CheckedImage[] } | { ok: false; error: string } {
  if (files.length > SUPPORT_MAX_IMAGES) {
    return { ok: false, error: `Send at most ${SUPPORT_MAX_IMAGES} images in one message.` };
  }

  const images: CheckedImage[] = [];

  for (const bytes of files) {
    const type = detectPhotoType(bytes);

    if (!type) return { ok: false, error: "Only JPEG, PNG and WebP images can be sent." };

    if (bytes.byteLength > SUPPORT_IMAGE_MAX_BYTES) {
      return { ok: false, error: "One of the images is too large to send." };
    }

    images.push({ bytes, type });
  }

  return { ok: true, images };
}

/**
 * Stores a message's images, before the message is saved. All or none: when
 * one fails, the rest are taken back.
 */
export async function storeImages(
  db: PrismaClient,
  storage: ImageStorage,
  school: { id: string; slug: string },
  images: readonly CheckedImage[],
): Promise<{ ok: true; ids: string[] } | { ok: false; error: string }> {
  if (images.length === 0) return { ok: true, ids: [] };

  const rows = await db.supportImage.createManyAndReturn({
    data: images.map((_, position) => ({
      schoolId: school.id,
      position,
      publicId: `${PHOTO_ROOT_FOLDER}/${school.slug}/support/${randomBytes(16).toString("hex")}`,
    })),
    select: { id: true, position: true, publicId: true },
  });
  rows.sort((a, b) => a.position - b.position);

  const uploads = await Promise.all(
    rows.map((row) => {
      const { bytes, type } = images[row.position]!;
      return storage.upload(row.publicId, bytes, type);
    }),
  );
  const ids = rows.map((row) => row.id);
  const failed = uploads.find((upload) => !upload.ok);

  if (failed && !failed.ok) {
    await discardImages(db, storage, ids);
    return failed;
  }

  return { ok: true, ids };
}

/** Takes back images that did not become part of a message. */
export async function discardImages(db: PrismaClient, storage: ImageStorage, ids: string[]) {
  return removeLoose(db, storage, { id: { in: ids } }, ids.length);
}

/** A send still under way is never this old. */
const LOOSE_AFTER_MS = 60 * 60_000;

/** Deletes every image no message holds any more. One that fails is tried again next time. */
export async function sweepLooseImages(
  db: PrismaClient,
  storage: ImageStorage,
  now: Date = new Date(),
) {
  return removeLoose(
    db,
    storage,
    { createdAt: { lt: new Date(now.getTime() - LOOSE_AFTER_MS) } },
    500,
  );
}

async function removeLoose(
  db: PrismaClient,
  storage: ImageStorage,
  which: { id: { in: string[] } } | { createdAt: { lt: Date } },
  take: number,
): Promise<{ removed: number; failed: number }> {
  const rows = await db.supportImage.findMany({
    where: { ...which, messageId: null },
    orderBy: { createdAt: "asc" },
    take,
    select: { id: true, publicId: true },
  });
  const gone: string[] = [];

  // Five at a time, to be kind to the storage's rate limit.
  for (let start = 0; start < rows.length; start += 5) {
    await Promise.all(
      rows.slice(start, start + 5).map(async (row) => {
        if (await storage.remove(row.publicId)) gone.push(row.id);
      }),
    );
  }

  // The file first, then its row: the row is the only record of the file.
  if (gone.length > 0) {
    await db.supportImage.deleteMany({ where: { id: { in: gone }, messageId: null } });
  }

  return { removed: gone.length, failed: rows.length - gone.length };
}

/**
 * Where an image is stored, if it belongs to a message still showing: in this
 * user's own chat, or for a monitor (null) in any.
 */
export async function findImage(
  db: PrismaClient,
  imageId: string,
  owner: Extract<ChatKey, { userId: string }> | null,
  now: Date = new Date(),
): Promise<string | null> {
  const image = await db.supportImage.findFirst({
    where: {
      id: imageId,
      message: {
        ...liveMessagesWhere(now),
        ...(owner ? { chat: { schoolId: owner.schoolId, userId: owner.userId } } : {}),
      },
    },
    select: { publicId: true },
  });

  return image?.publicId ?? null;
}
