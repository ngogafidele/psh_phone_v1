"use client";

import { MessageSquare } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { textDecisionParentAction } from "@/app/schools/[schoolId]/(workspace)/discipline/decision-actions";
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
import { previewDecisionTextAction } from "@/lib/actions/notice-texts";
import { toast } from "@/lib/toast";

/**
 * Texts Parent 1 about a decision taken without reaching them — never texted,
 * or the last text failed (2026-11-28), as permissions are. Confirmed, since
 * it spends an SMS; the text can be seen and changed first (administrators
 * and monitors are the only ones offered it). The server decides again.
 */
export function DecisionTextButton({
  schoolId,
  decisionId,
  studentName,
  hasParent1Phone,
  retry,
}: {
  schoolId: string;
  decisionId: string;
  studentName: string;
  hasParent1Phone: boolean;
  /** The last text failed, so this is a second attempt. */
  retry: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [smsBody, setSmsBody] = useState<string | null>(null);

  if (!hasParent1Phone) {
    return <span className="text-sm text-muted-foreground">No Parent 1 phone</span>;
  }

  function onConfirm() {
    const formData = new FormData();
    formData.set("decisionId", decisionId);
    if (smsBody !== null) formData.set("smsBody", smsBody);

    startTransition(async () => {
      const result = await textDecisionParentAction(schoolId, formData).catch(() => ({
        ok: false as const,
        error: "the connection dropped. Try again.",
      }));

      if (!result.ok) {
        toast.error(`Parent 1 was not texted: ${result.error}`, { duration: 10_000 });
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
            <MessageSquare /> {retry ? "Text again" : "Text Parent 1"}
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Text Parent 1 of {studentName}?</DialogTitle>
          <DialogDescription>
            One SMS from the school&apos;s balance, telling them the decision, its dates
            if it has any, and the points the student had.
          </DialogDescription>
        </DialogHeader>

        <SmsEditor
          load={() => previewDecisionTextAction(schoolId, decisionId)}
          onEditedChange={setSmsBody}
        />

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <Button type="button" onClick={onConfirm} pending={pending} pendingLabel="Sending…">
            <MessageSquare />
            Send text
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
