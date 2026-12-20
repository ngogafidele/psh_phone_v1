"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** One size whatever the image's shape, so the chat never jumps as images load. */
export const IMAGE_TILE = "size-28 rounded-xl border border-border bg-muted object-cover";

/**
 * An image in a chat: a small copy, and the whole image when pressed. Plain
 * `<img>`, as the bytes come from a route that checks who is asking, which
 * Next's image service could not do for the user.
 */
export function ChatImage({ src, label }: { src: string; label: string }) {
  const [failed, setFailed] = useState(false);
  const [fullFailed, setFullFailed] = useState(false);

  return (
    <Dialog onOpenChange={() => setFullFailed(false)}>
      <DialogTrigger
        render={
          <button
            type="button"
            aria-label={`Open ${label}`}
            className="shrink-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        }
      >
        {failed ? (
          <span
            className={cn(
              IMAGE_TILE,
              "flex items-center justify-center p-2 text-center text-xs text-muted-foreground",
            )}
          >
            Image did not load
          </span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- see above
          <img
            src={`${src}?size=small`}
            alt=""
            className={IMAGE_TILE}
            onError={() => setFailed(true)}
          />
        )}
      </DialogTrigger>

      <DialogContent className="sm:max-w-4xl">
        <DialogHeader className="pr-12">
          <DialogTitle>{label}</DialogTitle>
        </DialogHeader>
        {fullFailed ? (
          <p role="alert" className="py-8 text-center text-sm text-muted-foreground">
            The image could not be loaded. Close it and try again.
          </p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- see above
          <img
            src={src}
            alt={label}
            className="mx-auto max-h-[70dvh] min-h-40 max-w-full rounded-lg object-contain"
            onError={() => setFullFailed(true)}
          />
        )}
        {/* A phone can zoom in there. */}
        <a
          href={src}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 justify-self-center rounded-sm px-2 py-1 text-sm font-medium text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
        >
          <ExternalLink className="size-4" aria-hidden /> Open in a new tab
        </a>
      </DialogContent>
    </Dialog>
  );
}
