import { SUPPORT_IMAGE_MAX_BYTES, SUPPORT_IMAGE_MAX_DIMENSION } from "@/lib/support";

/** Tried in order until the image is small enough to send. */
const TRIES = [
  { scale: 1, quality: 0.85 },
  { scale: 1, quality: 0.7 },
  { scale: 0.75, quality: 0.7 },
  { scale: 0.5, quality: 0.7 },
  { scale: 0.5, quality: 0.4 },
];

/**
 * A chat image made small enough to send, in the browser: sharper than a
 * profile photo's copy (`profile-photo.tsx`), as a screenshot's text must stay
 * readable. Drawing it again also drops the original's metadata, GPS location
 * included. Throws for what the browser cannot open.
 */
export async function shrinkImage(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });

  try {
    const fit = Math.min(1, SUPPORT_IMAGE_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");

    for (const { scale, quality } of TRIES) {
      canvas.width = Math.max(1, Math.round(bitmap.width * fit * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * fit * scale));

      const context = canvas.getContext("2d");
      if (!context) throw new Error("No canvas");

      // JPEG has no transparency; a PNG's clear areas would otherwise go black.
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );

      if (!blob) throw new Error("Could not encode");
      if (blob.size <= SUPPORT_IMAGE_MAX_BYTES) {
        return new File([blob], "image.jpg", { type: "image/jpeg" });
      }
    }
  } finally {
    bitmap.close();
  }

  throw new Error("Too large");
}
