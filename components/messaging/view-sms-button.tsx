"use client";

import { Loader2, MessageSquareText } from "lucide-react";
import { useState, useTransition } from "react";

import { SmsStatusBadge } from "@/components/messaging/sms-status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { listNoticeMessagesAction, type NoticeMessage } from "@/lib/actions/notice-texts";
import { formatDateTime, formatNumber } from "@/lib/format";
import { SmsStatus } from "@/lib/generated/prisma/enums";

/**
 * Every text about one discipline record or permission, as it was sent
 * (2026-10-30): the words, the number, who sent it, when, and what became of
 * it, failed ones with their reason. Administrators and System Monitors
 * only; the server checks again. Loaded when opened, newest first.
 */
export function ViewSmsButton({
  schoolId,
  subject,
  studentName,
}: {
  schoolId: string;
  subject:
    | { disciplineRecordId: string }
    | { permissionId: string }
    | { disciplineDecisionId: string };
  studentName: string;
}) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<NoticeMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onOpenChange(next: boolean) {
    setOpen(next);

    if (!next) return;

    setMessages(null);
    setError(null);
    startTransition(async () => {
      const result = await listNoticeMessagesAction(schoolId, subject);

      if (result.ok) setMessages(result.messages);
      else setError(result.error);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={
          <Button variant="ghost" size="sm">
            <MessageSquareText /> View SMS
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Texts to Parent 1 of {studentName}</DialogTitle>
          <DialogDescription>
            Exactly as each was sent, newest first.
          </DialogDescription>
        </DialogHeader>

        {pending || (!messages && !error) ? (
          <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Loading…
          </p>
        ) : error ? (
          <p className="py-4 text-sm text-danger-strong">{error}</p>
        ) : messages && messages.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">No text was sent about this.</p>
        ) : (
          <ol className="space-y-3">
            {messages?.map((message) => (
              <li key={message.id} className="space-y-2 rounded-lg border border-border px-3 py-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <SmsStatusBadge status={message.status} />
                  <span>{formatDateTime(message.createdAt)}</span>
                  <span>· by {message.requestedBy}</span>
                  <span>· to {message.toPhone}</span>
                  {/* A failed text is refunded, whatever it was charged. */}
                  {message.status === SmsStatus.FAILED ? (
                    <span>· not charged</span>
                  ) : message.creditsCharged > 0 ? (
                    <span>· {formatNumber(message.creditsCharged)} SMS charged</span>
                  ) : null}
                </div>
                <p className="rounded-md bg-secondary/50 px-2 py-1.5 text-sm whitespace-pre-wrap">
                  {message.body}
                </p>
                {message.status === SmsStatus.FAILED && message.failureReason ? (
                  <p className="text-xs text-danger-strong">Why it failed: {message.failureReason}</p>
                ) : null}
                {message.status === SmsStatus.DELIVERED && message.deliveredAt ? (
                  <p className="text-xs text-success-strong">
                    Delivered {formatDateTime(message.deliveredAt)}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
