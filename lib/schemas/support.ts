import { z } from "zod";

import { SUPPORT_MAX_LENGTH } from "../support.ts";

/**
 * A chat message as the browser sends it; `imageCount` is the server's own
 * count of the files that came with it. The page path is checked apart
 * (`cleanPagePath`), and the images by their bytes (`checkSupportImages`).
 */
export const supportMessageSchema = z
  .object({
    body: z
      .string()
      .trim()
      .max(SUPPORT_MAX_LENGTH, `Keep the message to ${SUPPORT_MAX_LENGTH} characters.`),
    clientKey: z
      .string()
      .regex(/^[a-z0-9-]{8,64}$/, "This message could not be sent. Write it again."),
    imageCount: z.number().int().nonnegative(),
  })
  .refine(({ body, imageCount }) => body.length > 0 || imageCount > 0, {
    message: "Write a message or add an image.",
  });
