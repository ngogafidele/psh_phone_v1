"use client";

import { CircleAlert, ImagePlus, Loader2, SendHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, type ReactNode, type Ref } from "react";

import { ChatImage, IMAGE_TILE } from "@/components/support/chat-image";
import type { ChatSender } from "@/components/support/use-chat-sender";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatKigaliDate, formatKigaliTime } from "@/lib/format";
import { SUPPORT_MAX_IMAGES, SUPPORT_MAX_LENGTH, type SupportThread } from "@/lib/support";
import { cn } from "@/lib/utils";

/** "/schools/x/students/list" is "Students"; the school's own page, "Dashboard". */
function pageName(path: string) {
  const section = path.split("/")[3];
  return section ? section[0]!.toUpperCase() + section.slice(1) : "Dashboard";
}

const bubble = (mine: boolean) =>
  cn(
    "max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words whitespace-pre-wrap",
    mine
      ? "rounded-br-sm bg-primary text-primary-foreground"
      : "rounded-bl-sm bg-secondary text-secondary-foreground",
  );

/**
 * A support chat: its messages and the box to write in, the same for a school
 * user and a System Monitor, each with their own side's messages on the right.
 * It fills its parent, and only the messages scroll.
 */
export function ChatThread({
  thread,
  sender,
  forMonitor,
  imageBase,
  empty,
  inputRef,
}: {
  thread: SupportThread;
  sender: ChatSender;
  forMonitor: boolean;
  /** The route that gives this side its images, without the image's id. */
  imageBase: string;
  /** Shown while there is nothing in the chat. */
  empty: ReactNode;
  /** The box to write in, for a panel to focus as it opens. */
  inputRef?: Ref<HTMLTextAreaElement>;
}) {
  const fieldId = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const atBottom = useRef(true);

  const known = new Set(thread.messages.map((message) => message.id));
  const messages = [
    ...thread.messages,
    ...sender.sent.filter((message) => !known.has(message.id)),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const lastMine = messages.findLast((message) => message.fromMonitor === forMonitor);
  const last = sender.outgoing.at(-1);
  const lastKey = last?.clientKey ?? messages.at(-1)?.id;
  const lastIsMine = last !== undefined || messages.at(-1)?.fromMonitor === forMonitor;

  // Follow new messages, unless someone has scrolled up to read older ones.
  useEffect(() => {
    const element = scroller.current;
    if (element && (atBottom.current || lastIsMine)) element.scrollTop = element.scrollHeight;
  }, [lastKey, lastIsMine]);

  const tooLong = sender.draft.trim().length > SUPPORT_MAX_LENGTH;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        ref={scroller}
        role="log"
        aria-label="Messages"
        tabIndex={0}
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          atBottom.current = scrollHeight - scrollTop - clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {messages.length === 0 && sender.outgoing.length === 0 ? empty : null}

        <ul className="space-y-3">
          {messages.map((message, index) => {
            const before = messages[index - 1];
            const at = new Date(message.createdAt);
            const day = formatKigaliDate(at);
            const mine = message.fromMonitor === forMonitor;
            // Named again only when the user had moved to another page.
            const pageBefore = messages
              .slice(0, index)
              .findLast((other) => !other.fromMonitor)?.pagePath;

            return (
              <li key={message.id} className="space-y-3">
                {!before || formatKigaliDate(new Date(before.createdAt)) !== day ? (
                  <p className="text-center text-xs font-medium text-muted-foreground">{day}</p>
                ) : null}

                <div className={cn("flex flex-col gap-1", mine ? "items-end" : "items-start")}>
                  {/* Any monitor may answer, so each reply says who did. */}
                  {message.fromMonitor || !mine ? (
                    <p className="px-1 text-xs text-muted-foreground">
                      {message.senderName}
                      {message.fromMonitor && !forMonitor ? " · System Monitor" : ""}
                    </p>
                  ) : (
                    <span className="sr-only">You</span>
                  )}

                  {message.images.length > 0 ? (
                    <div className={cn("flex max-w-full flex-wrap gap-1.5", mine && "justify-end")}>
                      {message.images.map((id, place) => (
                        <ChatImage
                          key={id}
                          src={`${imageBase}/${id}`}
                          label={`Image ${place + 1} of ${message.images.length} from ${mine ? "you" : message.senderName}`}
                        />
                      ))}
                    </div>
                  ) : null}

                  {message.body ? <p className={bubble(mine)}>{message.body}</p> : null}

                  <p className="px-1 text-xs text-muted-foreground">
                    <time dateTime={message.createdAt}>{formatKigaliTime(at)}</time>
                    {message.id === lastMine?.id
                      ? thread.otherReadUpTo && thread.otherReadUpTo >= message.createdAt
                        ? " · Seen"
                        : " · Sent"
                      : null}
                    {message.pagePath && message.pagePath !== pageBefore ? (
                      <>
                        {" · "}
                        <Link
                          href={message.pagePath}
                          className="font-medium text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          Open page: {pageName(message.pagePath)}
                        </Link>
                      </>
                    ) : null}
                  </p>
                </div>
              </li>
            );
          })}

          {sender.outgoing.map((item) => (
            <li key={item.clientKey} className="flex flex-col items-end gap-1">
              {item.images.length > 0 ? (
                <div className="flex max-w-full flex-wrap justify-end gap-1.5 opacity-70">
                  {item.images.map((image) => (
                    // eslint-disable-next-line @next/next/no-img-element -- a local blob
                    <img key={image.url} src={image.url} alt="Your image" className={IMAGE_TILE} />
                  ))}
                </div>
              ) : null}
              {item.body ? <p className={cn(bubble(true), "opacity-70")}>{item.body}</p> : null}
              {item.error === null ? (
                <p className="px-1 text-xs text-muted-foreground">Sending…</p>
              ) : (
                <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                  <p role="alert" className="flex items-center gap-1 text-xs text-danger-strong">
                    <CircleAlert className="size-3.5 shrink-0" aria-hidden />
                    {item.error}
                  </p>
                  <Button size="xs" variant="outline" onClick={() => sender.retry(item)}>
                    Try again
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => sender.discard(item)}>
                    Remove
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      <form
        className="space-y-1.5 border-t border-border p-3"
        onSubmit={(event) => {
          event.preventDefault();
          sender.submit();
        }}
      >
        {sender.images.length > 0 ? (
          <ul className="flex flex-wrap gap-2 pb-1">
            {sender.images.map((image, index) => (
              <li key={image.url} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local blob */}
                <img
                  src={image.url}
                  alt={`Image ${index + 1} to send`}
                  className="size-20 rounded-lg border border-border object-cover"
                />
                {/* Big enough to press, small enough to see the image behind it. */}
                <button
                  type="button"
                  aria-label={`Remove image ${index + 1}`}
                  onClick={() => sender.removeImage(image)}
                  className="absolute top-0 right-0 flex size-11 items-start justify-end rounded-lg p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex size-5 items-center justify-center rounded-full bg-foreground text-background shadow-sm">
                    <X className="size-3.5" aria-hidden />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex items-end gap-2">
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            onChange={(event) => {
              void sender.addImages([...(event.target.files ?? [])]);
              // So choosing the same image again is noticed.
              event.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="pointer-coarse:size-11"
            aria-label="Add images"
            disabled={sender.preparing || sender.images.length >= SUPPORT_MAX_IMAGES}
            onClick={() => fileInput.current?.click()}
          >
            {sender.preparing ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : (
              <ImagePlus aria-hidden />
            )}
          </Button>
          <label htmlFor={fieldId} className="sr-only">
            Message
          </label>
          <Textarea
            id={fieldId}
            ref={inputRef}
            value={sender.draft}
            onChange={(event) => sender.setDraft(event.target.value)}
            onPaste={(event) => {
              // A screenshot copied to the clipboard.
              const files = [...event.clipboardData.files];
              if (files.length === 0) return;
              event.preventDefault();
              void sender.addImages(files);
            }}
            onKeyDown={(event) => {
              // Enter sends with a keyboard. On a phone it starts a new line,
              // as Send is right beside the box there.
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                !window.matchMedia("(pointer: coarse)").matches
              ) {
                event.preventDefault();
                sender.submit();
              }
            }}
            placeholder="Write a message"
            rows={1}
            aria-invalid={tooLong || undefined}
            aria-describedby={tooLong ? `${fieldId}-error` : undefined}
            className="max-h-40 min-h-9 pointer-coarse:min-h-11"
          />
          <Button type="submit" disabled={!sender.canSend}>
            <SendHorizontal aria-hidden /> Send
          </Button>
        </div>
        {sender.imageError ? (
          <p role="alert" className="text-xs text-danger-strong">
            {sender.imageError}
          </p>
        ) : null}
        {tooLong ? (
          <p id={`${fieldId}-error`} role="alert" className="text-xs text-danger-strong">
            Keep the message to {SUPPORT_MAX_LENGTH} characters. It has {sender.draft.trim().length}.
          </p>
        ) : null}
      </form>
    </div>
  );
}
