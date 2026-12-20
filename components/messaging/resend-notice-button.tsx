"use client";

import { Loader2, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { SmsEditor } from "@/components/messaging/sms-editor";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { resendDisciplineNoticeAction } from "@/lib/actions/messaging";
import { previewResendNoticeAction } from "@/lib/actions/notice-texts";

/**
 * Texts Parent 1 again about a discipline record whose last text failed.
 *
 * Confirmed rather than one-click: it spends an SMS, and the rows sit in
 * dense tables. The server decides again that the last text failed. An
 * administrator may see the text and change it first (2026-10-30).
 */
export function ResendNoticeButton({
  schoolId,
  disciplineRecordId,
  studentName,
  canEditSms,
}: {
  schoolId: string;
  disciplineRecordId: string;
  studentName: string;
  /** Administrators and System Monitors see and may edit the text. */
  canEditSms: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  /** The administrator's own wording, or null for the same text again. */
  const [smsBody, setSmsBody] = useState<string | null>(null);

  function onConfirm() {
    startTransition(async () => {
      const result = await resendDisciplineNoticeAction(
        schoolId,
        disciplineRecordId,
        smsBody ?? undefined,
      );

      if (!result.ok) {
        toast.error(`Parent 1 was not texted: ${result.error}`, {
          duration: 10_000,
        });
      } else {
        toast.success(`Parent 1 of ${studentName} was texted again.`);
      }

      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setSmsBody(null);
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <RotateCcw /> Text again
          </Button>
        }
      />

      <DialogContent className={canEditSms ? "sm:max-w-lg" : "sm:max-w-md"}>
        <DialogHeader>
          <DialogTitle>Text Parent 1 of {studentName} again?</DialogTitle>
          <DialogDescription>
            The same text as the one that failed, to the Parent 1 number on
            the student&apos;s record now. One SMS from the school&apos;s
            balance; the failed one was not charged.
          </DialogDescription>
        </DialogHeader>

        {canEditSms ? (
          <SmsEditor
            load={() => previewResendNoticeAction(schoolId, disciplineRecordId)}
            onEditedChange={setSmsBody}
          />
        ) : null}

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>
            Cancel
          </DialogClose>
          <Button type="button" onClick={onConfirm} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <RotateCcw />}
            Send again
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
