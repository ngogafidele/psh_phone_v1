"use client";

import { Power, PowerOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { setMonitorActiveAction } from "@/app/system/account-actions";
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
 * Switches another System Monitor's access off (confirmed) or back on (one
 * click), as violations and subjects are switched. The server refuses one's
 * own account and anything that would leave no active monitor.
 */
export function MonitorAccessButton({
  userId,
  name,
  active,
}: {
  userId: string;
  name: string;
  active: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function apply(next: boolean) {
    startTransition(async () => {
      const result = await setMonitorActiveAction(userId, next);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(next ? `${name} can sign in again.` : `${name}'s access is switched off.`);
      setOpen(false);
      router.refresh();
    });
  }

  if (!active) {
    return (
      <Dialog open={open} onOpenChange={(next) => (pending ? undefined : setOpen(next))}>
        <DialogTrigger render={<Button variant="outline" size="sm" />}>
          <Power />
          Reactivate
        </DialogTrigger>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Let {name} sign in again?</DialogTitle>
            <DialogDescription>
              They can sign in at once, as a System Monitor, with their own password.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
              Cancel
            </DialogClose>
            <Button type="button" onClick={() => apply(true)} pending={pending} pendingLabel="Reactivating…">
              <Power />
              Reactivate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (pending ? undefined : setOpen(next))}>
      <DialogTrigger render={<Button variant="destructive" size="sm" />}>
        <PowerOff />
        Deactivate
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Switch off {name}&apos;s access?</DialogTitle>
          <DialogDescription>
            They are signed out at once and cannot sign in until a System Monitor
            reactivates them. Nothing they did is removed.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
            Cancel
          </DialogClose>
          <Button
            type="button"
            variant="destructive-solid"
            onClick={() => apply(false)}
            pending={pending}
            pendingLabel="Deactivating…"
          >
            <PowerOff />
            Deactivate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
