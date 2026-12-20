"use client";

import { GraduationCap, Loader2, UserMinus } from "lucide-react";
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
 * Makes a staff member a Studies manager, or no longer one (2026-12-16),
 * confirmed in a dialog either way: it gives a lot, and taking it away stops
 * them mid-work.
 *
 * `change` is a Server Action already bound to the school and staff record on
 * the server page; only on or off travels from here, and the action re-checks
 * everything.
 */
export function StudiesManagerDialog({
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

      toast.success(on ? `${name} now manages Studies.` : `${name} no longer manages Studies.`);
      setOpen(false);
      router.refresh();
    });
  }

  const Icon = on ? GraduationCap : UserMinus;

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
            <Icon /> {on ? "Make Studies manager" : "Stop managing Studies"}
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {on ? `Make ${name} a Studies manager?` : `Stop ${name} managing Studies?`}
          </DialogTitle>
          <DialogDescription>
            {on
              ? "They get everything the Director of Studies has: adding and editing subjects, entering and changing marks in every subject, remarks and decisions, report cards and every Studies download, and editing the timetables."
              : "They go back to what their position allows: marks only for the subjects they teach, and no report downloads."}{" "}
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
            {on ? "Make Studies manager" : "Stop managing Studies"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
