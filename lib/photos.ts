// Relative imports only (none needed today): the unit tests and the
// verification script import this under plain node.

/**
 * Profile photos: where they live on Cloudinary, and what counts as one.
 *
 * Layout, one folder per school so a school's images can be found, audited or
 * removed together:
 *
 *   school_management/
 *     <school slug>/
 *       logo_3b9e0f72c1aa      the school's own logo, at its folder's root
 *       students/   KHA20260024_9f2c41d07a3e
 *       staff/      KHA-ST-007_51be0c6a92d4
 *
 * The slug, not the name, names the school's folder: it is unique and
 * URL-safe, where two schools can share a name and a name can hold anything.
 * Each image's full public ID is stored on its row, so finding or deleting it
 * never depends on rebuilding this path — a renamed slug would leave old
 * images where they are, still working.
 */

export const PHOTO_ROOT_FOLDER = "school_management";

export type PhotoOwnerKind = "students" | "staff" | "school";

export const PHOTO_OWNER_KINDS: readonly PhotoOwnerKind[] = [
  "students",
  "staff",
  "school",
];

/** A school's logo sits in the school's own folder, beside students/ and staff/. */
export function photoFolder(schoolSlug: string, kind: PhotoOwnerKind) {
  const school = `${PHOTO_ROOT_FOLDER}/${schoolSlug}`;

  return kind === "school" ? school : `${school}/${kind}`;
}

/**
 * The image's own name inside its folder: the person's human-facing number,
 * so the Media Library reads sensibly, plus a random suffix.
 *
 * The suffix matters twice over. Each upload gets a new public ID, so a
 * replaced photo can never be served from a CDN cache of the old one. And
 * delivery URLs are public, so the suffix keeps them from being guessed from
 * a student number, which appears on rosters and in exports.
 */
export function photoName(personNumber: string, randomSuffix: string) {
  const safe = personNumber.replace(/[^A-Za-z0-9_-]/g, "") || "photo";

  return `${safe}_${randomSuffix}`;
}

/**
 * What the server accepts after the browser has shrunk the photo. The
 * browser re-encodes to JPEG, so a real upload is ~100–300 KB; this cap only
 * has to stop abuse, and sits below the Server Action body limit (3 MB).
 */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

/** What the browser hands in before shrinking — a modern phone photo. */
export const MAX_ORIGINAL_PHOTO_BYTES = 20 * 1024 * 1024;

/** The longest side, in pixels, a stored photo is reduced to. */
export const PHOTO_MAX_DIMENSION = 1024;

/**
 * How the browser prepares an image before upload.
 *
 * People's photos become JPEG: small, and a photo has nothing transparent.
 * A logo stays PNG, because logos are drawn graphics that often have a
 * transparent background, and JPEG would fill it with white — visible as a
 * white box on the navy sidebar. A logo is never shown large, so 512px is
 * plenty and keeps the PNG small.
 */
export const PHOTO_ENCODING: Record<
  PhotoOwnerKind,
  { mime: "image/jpeg" | "image/png"; maxDimension: number }
> = {
  students: { mime: "image/jpeg", maxDimension: PHOTO_MAX_DIMENSION },
  staff: { mime: "image/jpeg", maxDimension: PHOTO_MAX_DIMENSION },
  school: { mime: "image/png", maxDimension: 512 },
};

export type PhotoType = "jpeg" | "png" | "webp";

/**
 * Identified from the file's first bytes, not its name or MIME type — both
 * come from the client and say nothing about what was actually sent.
 */
export function detectPhotoType(bytes: Uint8Array): PhotoType | null {
  const starts = (...signature: number[]) =>
    bytes.length >= signature.length &&
    signature.every((byte, index) => bytes[index] === byte);

  if (starts(0xff, 0xd8, 0xff)) {
    return "jpeg";
  }

  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
    return "png";
  }

  // "RIFF" <4-byte size> "WEBP"
  if (
    starts(0x52, 0x49, 0x46, 0x46) &&
    bytes.length >= 12 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }

  return null;
}

export type PhotoCheck =
  | { ok: true; type: PhotoType }
  | { ok: false; error: string };

export function checkPhotoBytes(bytes: Uint8Array): PhotoCheck {
  if (bytes.byteLength === 0) {
    return { ok: false, error: "That file is empty." };
  }

  if (bytes.byteLength > MAX_PHOTO_BYTES) {
    return { ok: false, error: "That photo is larger than 2 MB." };
  }

  const type = detectPhotoType(bytes);

  if (!type) {
    return {
      ok: false,
      error: "That is not a JPEG, PNG or WebP image.",
    };
  }

  return { ok: true, type };
}
