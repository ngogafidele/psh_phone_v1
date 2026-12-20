"use client";

import { Loader2, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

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
import { resendFailedDisciplineNoticesAction } from "@/lib/actions/messaging";

/** Confirmed, because each one is billed again. */
export function ResendAllNoticesButton({
  schoolId,
  failed,
}: {
  schoolId: string;
  failed: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function onResend() {
    startTransition(async () => {
      const result = await resendFailedDisciplineNoticesAction(schoolId);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      const sent = `Texted ${result.sent} ${result.sent === 1 ? "parent" : "parents"} again.`;

      if (result.notSent > 0) {
        toast.error(`${sent} ${result.notSent} not sent: ${result.firstError}`, {
          duration: 10_000,
        });
      } else {
        toast.success(sent);
      }

      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" />}>
        <RotateCcw />
        Send all again ({failed})
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Send the failed discipline texts again?</DialogTitle>
          <DialogDescription>
            {failed === 1 ? "It goes" : `All ${failed} go`} again, the same
            words, each to the Parent 1 number on the student&apos;s record
            now. Each one is billed again; the failed ones were not
            charged. This can take a minute.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>
            Cancel
          </DialogClose>
          <Button type="button" onClick={onResend} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <RotateCcw />}
            Send again
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
