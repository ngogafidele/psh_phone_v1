"use client";

import { ArrowRightLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { setSmsProviderAction } from "@/app/system/sms-actions";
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

/**
 * Switches the SMS provider, confirmed first: every school's next message goes
 * through it. The server refuses a provider that is not configured.
 */
export function SmsProviderSwitch({
  provider,
  label,
  activeLabel,
}: {
  provider: string;
  label: string;
  activeLabel: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function apply() {
    startTransition(async () => {
      const result = await setSmsProviderAction(provider);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(`New SMS now go through ${result.label}.`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <ArrowRightLeft />
        Switch to {label}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Send SMS through {label}?</DialogTitle>
          <DialogDescription>
            Every school&apos;s next message goes through {label} instead of {activeLabel}, under
            its own sender name and price. Messages already sent keep being checked with the
            provider that sent them. Failed messages can then be sent again with Resend.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
            Cancel
          </DialogClose>
          <Button type="button" onClick={apply} pending={pending} pendingLabel="Switching…">
            <ArrowRightLeft />
            Switch to {label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
