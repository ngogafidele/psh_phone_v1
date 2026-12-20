import "server-only";

import { privateImageStorage } from "@/lib/cloudinary";
import { prisma } from "@/lib/db";
import { supportMessageSchema } from "@/lib/schemas/support";
import { SUPPORT_MAX_IMAGES, type SupportSendResult } from "@/lib/support";
import { expectSupportAlert } from "@/lib/support-alerts";
import { checkSupportImages, discardImages, storeImages } from "@/lib/support-images";
import { checkBeforeSend, sendSupportMessage, type ChatKey } from "@/lib/support-store";

/**
 * Sending one message with its images, the same for both sides of the chat.
 * The caller has already resolved who is writing, in which chat, and the
 * chat's school. `formData`: body, clientKey, and up to 3 `image` files.
 */
export async function sendFromForm(
  key: ChatKey,
  school: { id: string; slug: string },
  sender: { senderId: string; fromMonitor: boolean; pagePath: string | null },
  formData: FormData,
): Promise<SupportSendResult> {
  const files = formData.getAll("image").filter((value) => value instanceof File);
  const parsed = supportMessageSchema.safeParse({
    body: formData.get("body"),
    clientKey: formData.get("clientKey"),
    imageCount: files.length,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the message." };
  }

  // One more than allowed is enough to refuse, whatever was posted.
  const checked = checkSupportImages(
    await Promise.all(
      files
        .slice(0, SUPPORT_MAX_IMAGES + 1)
        .map(async (file) => new Uint8Array(await file.arrayBuffer())),
    ),
  );

  if (!checked.ok) return checked;

  const { body, clientKey } = parsed.data;
  const settled = await checkBeforeSend(prisma, key, { ...sender, clientKey });

  if (settled) return settled.ok ? settled : { ok: false, error: REFUSALS[settled.reason] };

  const stored = await storeImages(prisma, privateImageStorage, school, checked.images);

  if (!stored.ok) return stored;

  const result = await sendSupportMessage(prisma, key, {
    ...sender,
    body,
    clientKey,
    imageIds: stored.ids,
  });

  // Not used after all: refused, or saved already by another try of the same message.
  const used = result.ok && stored.ids.every((id) => result.message.images.includes(id));
  if (!used) await discardImages(prisma, privateImageStorage, stored.ids);
  // Either side's message may be emailed about in 5 minutes.
  if (result.ok) expectSupportAlert();

  return result.ok ? result : { ok: false, error: REFUSALS[result.reason] };
}

const REFUSALS = {
  "too-many": "You have sent many messages in a short time. Wait a few minutes, then try again.",
  "not-found": "This message could not be sent. Write it again.",
} as const;
