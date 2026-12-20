"use client";

import { Loader2, ShieldAlert, UserMinus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import type { ActionResult } from "@/app/schools/[schoolId]/(workspace)/staff/actions";
import { Callout } from "@/components/shared/callout";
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
 * Makes a staff member a Discipline manager, or no longer one (2026-12-16),
 * confirmed in a dialog either way, as `StudiesManagerDialog`: it gives a
 * lot, expelling included, and taking it away stops them mid-work.
 *
 * `change` is a Server Action already bound to the school and staff record on
 * the server page; only on or off travels from here, and the action re-checks
 * everything.
 */
export function DisciplineManagerDialog({
  name,
  isManager,
  change,
}: {
  name: string;
  isManager: boolean;
  change: (on: boolean) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const on = !isManager;

  function save() {
    setError(null);

    startTransition(async () => {
      const result = await change(on);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success(
        on ? `${name} now manages Discipline.` : `${name} no longer manages Discipline.`,
      );
      setOpen(false);
      router.refresh();
    });
  }

  const Icon = on ? ShieldAlert : UserMinus;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <Icon /> {on ? "Make Discipline manager" : "Stop managing Discipline"}
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {on ? `Make ${name} a Discipline manager?` : `Stop ${name} managing Discipline?`}
          </DialogTitle>
          <DialogDescription>
            {on
              ? "They get everything a school administrator has in Discipline: the violations list, the red line, decisions (expelling a student included), a violation for a whole class, editing and deleting anyone's records, and changing the text to the parent. Changing the current term stays with administrators."
              : "They go back to what their position allows: recording violations and editing their own records (and the violations list, for a matron or patron)."}{" "}
            It takes effect on their next page.
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <Callout tone="danger" role="alert">
            {error}
          </Callout>
        ) : null}

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>
            Cancel
          </DialogClose>
          <Button type="button" onClick={save} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Icon />}
            {on ? "Make Discipline manager" : "Stop managing Discipline"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
