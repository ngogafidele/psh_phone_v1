import "server-only";

import { notFound } from "next/navigation";

import { fetchPrivateImage } from "@/lib/cloudinary";
import { prisma } from "@/lib/db";
import { detectPhotoType } from "@/lib/photos";
import { SUPPORT_IMAGE_SMALL } from "@/lib/support";
import { findImage } from "@/lib/support-images";

/**
 * A support image's bytes, through the app: its address on Cloudinary never
 * reaches the browser. `owner` is the user whose chat it must be in, or null
 * for a monitor; the caller has checked who is asking. `?size=small` gives the
 * copy shown in the chat.
 */
export async function supportImageResponse(
  request: Request,
  imageId: string,
  owner: { schoolId: string; userId: string } | null,
): Promise<Response> {
  const publicId = await findImage(prisma, imageId, owner);
  if (!publicId) notFound();

  const small = new URL(request.url).searchParams.get("size") === "small";
  const bytes = await fetchPrivateImage(publicId, small ? SUPPORT_IMAGE_SMALL : null);
  const type = bytes && detectPhotoType(bytes);

  if (!bytes || !type) {
    return new Response("The image could not be loaded just now.", {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return new Response(bytes, {
    headers: {
      "Content-Type": `image/${type}`,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
      // This browser only, and not for long: school computers are shared.
      "Cache-Control": "private, max-age=600",
    },
  });
}
