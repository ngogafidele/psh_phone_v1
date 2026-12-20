"use client";

import { MessageSquare } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { textParentAction } from "@/app/schools/[schoolId]/(workspace)/permissions/actions";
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
import { previewPermissionTextAction } from "@/lib/actions/notice-texts";

/**
 * Texts Parent 1 about a permission granted without reaching them — never
 * texted, or the last text failed.
 *
 * Confirmed rather than one-click: it spends an SMS from the school's
 * balance, and the rows sit in a dense table where the wrong one is easy to
 * hit. The server decides again whether a text is still allowed. An
 * administrator may see the text and change it first (2026-10-30).
 */
export function TextParentButton({
  schoolId,
  permissionId,
  studentName,
  hasParent1Phone,
  retry,
  canEditSms,
}: {
  schoolId: string;
  permissionId: string;
  studentName: string;
  hasParent1Phone: boolean;
  /** The last text failed, so this is a second attempt. */
  retry: boolean;
  /** Administrators and System Monitors see and may edit the text. */
  canEditSms: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  /** The administrator's own wording, or null for the standard text. */
  const [smsBody, setSmsBody] = useState<string | null>(null);

  const label = retry ? "Text again" : "Text Parent 1";

  if (!hasParent1Phone) {
    return (
      <span className="text-sm text-muted-foreground">No Parent 1 phone to text.</span>
    );
  }

  function onConfirm() {
    const formData = new FormData();
    formData.set("permissionId", permissionId);
    if (smsBody !== null) formData.set("smsBody", smsBody);

    startTransition(async () => {
      // A dropped connection is an error that stays, not the error page (PM-08).
      const result = await textParentAction(schoolId, formData).catch(() => ({
        ok: false as const,
        error: "the connection dropped. Try again.",
      }));

      if (!result.ok) {
        toast.error(`Parent 1 was not texted: ${result.error}`, {
          duration: 10_000,
        });
      } else {
        toast.success(`Parent 1 of ${studentName} was texted.`);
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
            <MessageSquare /> {label}
          </Button>
        }
      />

      <DialogContent className={canEditSms ? "sm:max-w-lg" : "sm:max-w-md"}>
        <DialogHeader>
          <DialogTitle>Text Parent 1 of {studentName}?</DialogTitle>
          <DialogDescription>
            One SMS from the school&apos;s balance, telling them where the
            student is going, when, the reason, and when they are due back.
          </DialogDescription>
        </DialogHeader>

        {canEditSms ? (
          <SmsEditor
            load={() => previewPermissionTextAction(schoolId, permissionId)}
            onEditedChange={setSmsBody}
          />
        ) : null}

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>
            Cancel
          </DialogClose>
          <Button type="button" onClick={onConfirm} pending={pending} pendingLabel="Sending…">
            <MessageSquare />
            Send text
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
