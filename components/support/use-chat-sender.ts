"use client";

import { useState } from "react";

import { shrinkImage } from "@/components/support/shrink-image";
import { MAX_ORIGINAL_PHOTO_BYTES } from "@/lib/photos";
import {
  SUPPORT_MAX_IMAGES,
  SUPPORT_MAX_LENGTH,
  type SupportMessageView,
  type SupportSendResult,
} from "@/lib/support";

/** An image chosen and shrunk; `url` is the browser's own copy, for showing it. */
export type DraftImage = { file: File; url: string };

type Outgoing = { clientKey: string; body: string; images: DraftImage[] };

/** A message on its way: shown at once, and kept with its reason if it fails. */
export type OutgoingMessage = Outgoing & { error: string | null };

/** `crypto.randomUUID` needs HTTPS; this only has to be unique within one chat. */
function newClientKey() {
  const part = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0");
  return `${Date.now().toString(36)}-${part()}${part()}`;
}

const release = (images: DraftImage[]) => images.forEach(({ url }) => URL.revokeObjectURL(url));

/**
 * The writing half of a chat: the draft, its images, and each message from
 * pressing Send until the server has it. A failed one keeps its key, so trying
 * it again can never save it twice. Held by the component that outlives the
 * panel, so closing the chat loses neither.
 */
export function useChatSender(
  send: (formData: FormData) => Promise<SupportSendResult>,
  onSent: () => void,
) {
  const [draft, setDraft] = useState("");
  const [images, setImages] = useState<DraftImage[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [outgoing, setOutgoing] = useState<OutgoingMessage[]>([]);
  // Saved, but perhaps not yet in the list the server last gave.
  const [sent, setSent] = useState<SupportMessageView[]>([]);

  const body = draft.trim();
  const canSend =
    !preparing && (body.length > 0 || images.length > 0) && body.length <= SUPPORT_MAX_LENGTH;

  async function deliver({ clientKey, body, images }: Outgoing) {
    const formData = new FormData();
    formData.set("clientKey", clientKey);
    formData.set("body", body);
    for (const { file } of images) formData.append("image", file);

    let result: SupportSendResult;

    try {
      result = await send(formData);
    } catch {
      result = { ok: false, error: "Not sent. Check your internet connection." };
    }

    if (result.ok) {
      const { message } = result;
      setSent((list) => [...list, message]);
      setOutgoing((list) => list.filter((item) => item.clientKey !== clientKey));
      release(images);
      onSent();
    } else {
      const { error } = result;
      setOutgoing((list) =>
        list.map((item) => (item.clientKey === clientKey ? { ...item, error } : item)),
      );
    }
  }

  return {
    draft,
    setDraft,
    images,
    preparing,
    imageError,
    canSend,
    outgoing,
    sent,
    async addImages(files: File[]) {
      if (files.length === 0 || preparing) return;

      const room = SUPPORT_MAX_IMAGES - images.length;
      let problem =
        files.length > room ? `Send at most ${SUPPORT_MAX_IMAGES} images in one message.` : null;

      setImageError(null);
      setPreparing(true);

      const added: DraftImage[] = [];

      for (const file of files.slice(0, room)) {
        if (file.size > MAX_ORIGINAL_PHOTO_BYTES) {
          problem = "That image is too large. Choose one under 20 MB.";
          continue;
        }

        try {
          const small = await shrinkImage(file);
          added.push({ file: small, url: URL.createObjectURL(small) });
        } catch {
          problem = "That file could not be opened as an image. Choose a JPEG, PNG or WebP.";
        }
      }

      setImages((list) => [...list, ...added]);
      setImageError(problem);
      setPreparing(false);
    },
    removeImage(image: DraftImage) {
      setImages((list) => list.filter((other) => other.url !== image.url));
      setImageError(null);
      release([image]);
    },
    submit() {
      if (!canSend) return;

      const item = { clientKey: newClientKey(), body, images };
      setDraft("");
      setImages([]);
      setImageError(null);
      setOutgoing((list) => [...list, { ...item, error: null }]);
      void deliver(item);
    },
    retry(item: OutgoingMessage) {
      setOutgoing((list) =>
        list.map((other) =>
          other.clientKey === item.clientKey ? { ...other, error: null } : other,
        ),
      );
      void deliver(item);
    },
    discard(item: OutgoingMessage) {
      setOutgoing((list) => list.filter((other) => other.clientKey !== item.clientKey));
      release(item.images);
    },
  };
}

export type ChatSender = ReturnType<typeof useChatSender>;
