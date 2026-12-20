// Server only: reads CLOUDINARY_API_SECRET. Relative imports so
// `prisma/verify-photos.mts` can run this exact code under plain node.
import { randomBytes } from "node:crypto";

import { v2 as cloudinary } from "cloudinary";

import {
  PHOTO_MAX_DIMENSION,
  photoFolder,
  photoName,
  type PhotoOwnerKind,
  type PhotoType,
} from "./photos.ts";

/**
 * The Cloudinary boundary for profile photos.
 *
 * Like the SMS provider, it never throws: Cloudinary being unreachable or
 * misconfigured is an ordinary outcome, reported back as a result the action
 * can show, not an exception that becomes a 500.
 *
 * Configured from the three variables explicitly rather than CLOUDINARY_URL,
 * so the cloud name the browser builds URLs from (NEXT_PUBLIC_…) and the one
 * the server uploads to cannot disagree.
 */

function configure() {
  const cloud_name = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const api_key = process.env.CLOUDINARY_API_KEY;
  const api_secret = process.env.CLOUDINARY_API_SECRET;

  if (!cloud_name || !api_key || !api_secret) {
    return false;
  }

  cloudinary.config({ cloud_name, api_key, api_secret, secure: true });

  return true;
}

const NOT_CONFIGURED =
  "Photo storage is not set up on this server. Ask the system administrator to configure Cloudinary.";

export type PhotoUpload = {
  schoolSlug: string;
  kind: PhotoOwnerKind;
  /** Student or staff number, for a readable name in the Media Library. */
  personNumber: string;
  bytes: Uint8Array;
  type: PhotoType;
};

export type PhotoUploadResult =
  | { ok: true; publicId: string }
  | { ok: false; error: string };

export async function uploadProfilePhoto(
  upload: PhotoUpload,
): Promise<PhotoUploadResult> {
  if (!configure()) {
    return { ok: false, error: NOT_CONFIGURED };
  }

  const dataUri = `data:image/${upload.type};base64,${Buffer.from(upload.bytes).toString("base64")}`;

  try {
    const result = await cloudinary.uploader.upload(dataUri, {
      resource_type: "image",
      folder: photoFolder(upload.schoolSlug, upload.kind),
      public_id: photoName(upload.personNumber, randomBytes(6).toString("hex")),
      // A fresh name every time, so nothing is ever overwritten in place.
      overwrite: false,
      unique_filename: false,
      // Stored no larger than it is ever shown, whatever arrived: the browser
      // shrinks photos too, but the server does not rely on it.
      transformation: [
        { width: PHOTO_MAX_DIMENSION, height: PHOTO_MAX_DIMENSION, crop: "limit" },
      ],
    });

    return { ok: true, publicId: result.public_id };
  } catch (error) {
    console.error("[cloudinary] upload failed", error);

    return {
      ok: false,
      error: "The photo could not be uploaded just now. Try again in a moment.",
    };
  }
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * A stored image as PNG bytes, for a document that embeds it (the permission
 * slip's logo). Cloudinary converts it on delivery, so a logo uploaded as any
 * type arrives as the PNG that PDFKit can draw. Null when there is no cloud
 * name, Cloudinary is unreachable or slow, or what comes back is not a PNG:
 * the document is then made without it.
 */
export async function fetchImageAsPng(
  publicId: string,
  maxDimension: number,
): Promise<Buffer | null> {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;

  if (!cloudName) {
    return null;
  }

  const url =
    `https://res.cloudinary.com/${cloudName}/image/upload/` +
    `c_limit,w_${maxDimension},h_${maxDimension}/${publicId}.png`;

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });

    if (!response.ok) {
      console.error(`[cloudinary] ${publicId}: HTTP ${response.status}`);
      return null;
    }

    const bytes = Buffer.from(await response.arrayBuffer());

    return PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)
      ? bytes
      : null;
  } catch (error) {
    console.error(`[cloudinary] could not fetch ${publicId}`, error);

    return null;
  }
}

/**
 * Support chat images (2026-12-14), which may show student data. Unlike a
 * profile photo, they are uploaded as `authenticated`: Cloudinary refuses any
 * request that is not signed with the API secret, so they leave it only
 * through the app's own routes. The caller chooses the public ID, because it
 * is recorded before the upload (`lib/support-images.ts`).
 */
export async function uploadPrivateImage(
  publicId: string,
  bytes: Uint8Array,
  type: PhotoType,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!configure()) {
    return { ok: false, error: "Images cannot be sent on this server. Send the message without them." };
  }

  try {
    await cloudinary.uploader.upload(
      `data:image/${type};base64,${Buffer.from(bytes).toString("base64")}`,
      {
        resource_type: "image",
        type: "authenticated",
        public_id: publicId,
        overwrite: false,
        unique_filename: false,
        timeout: 45_000,
      },
    );

    return { ok: true };
  } catch (error) {
    console.error("[cloudinary] private upload failed", error);

    return { ok: false, error: "The images could not be sent just now." };
  }
}

/** A private image's bytes, whole or reduced to `maxDimension`; null when it cannot be had. */
export async function fetchPrivateImage(
  publicId: string,
  maxDimension: number | null,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!configure()) {
    return null;
  }

  const url = cloudinary.url(publicId, {
    resource_type: "image",
    type: "authenticated",
    sign_url: true,
    secure: true,
    ...(maxDimension
      ? { transformation: [{ width: maxDimension, height: maxDimension, crop: "limit" }] }
      : {}),
  });

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000), cache: "no-store" });

    if (!response.ok) {
      console.error(`[cloudinary] private image: HTTP ${response.status}`);
      return null;
    }

    return new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    console.error("[cloudinary] could not fetch a private image", error);

    return null;
  }
}

/** True once the file is gone, also when it was never there. */
export async function deletePrivateImage(publicId: string): Promise<boolean> {
  if (!configure()) {
    return false;
  }

  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: "image",
      type: "authenticated",
      invalidate: true,
    });

    return result?.result === "ok" || result?.result === "not found";
  } catch (error) {
    console.error("[cloudinary] could not delete a private image", error);

    return false;
  }
}

/**
 * Best effort. Called after the database has stopped pointing at an image,
 * so a failure here leaves an unused file on Cloudinary — logged, never shown
 * to the user, and never a reason to undo what they asked for.
 */
export async function deleteProfilePhoto(publicId: string): Promise<boolean> {
  if (!configure()) {
    return false;
  }

  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: "image",
      invalidate: true,
    });

    return result?.result === "ok" || result?.result === "not found";
  } catch (error) {
    console.error(`[cloudinary] could not delete ${publicId}`, error);

    return false;
  }
}

/** Storing and deleting, as the support chat's functions take them (a stub in the checks). */
export const privateImageStorage = {
  upload: uploadPrivateImage,
  remove: deletePrivateImage,
};
