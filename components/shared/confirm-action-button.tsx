"use client";

import { Loader2, RotateCcw, Trash2 } from "lucide-react";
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
import type { DeletionResult } from "@/lib/actions/deletions";

/**
 * A System Monitor's Delete or Restore, confirmed in a dialog.
 *
 * `action` is a Server Action already bound to its target on the server page,
 * so this component never holds or sends an id of its own. After a delete on
 * a profile page, `redirectTo` leaves the page the record has gone from.
 */
export function ConfirmActionButton({
  kind,
  label,
  title,
  description,
  confirmLabel,
  success,
  action,
  redirectTo,
  iconOnly = false,
}: {
  kind: "delete" | "restore";
  /** The trigger's text, or its accessible name when `iconOnly`. */
  label: string;
  title: string;
  description: string;
  confirmLabel: string;
  success: string;
  action: () => Promise<DeletionResult>;
  redirectTo?: string;
  iconOnly?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const Icon = kind === "delete" ? Trash2 : RotateCcw;

  function confirm() {
    startTransition(async () => {
      const result = await action();

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(success);
      setOpen(false);

      if (redirectTo) {
        router.push(redirectTo);
      } else {
        router.refresh();
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            variant={iconOnly ? "ghost" : "outline"}
            size={iconOnly ? "sm" : "default"}
            aria-label={iconOnly ? label : undefined}
          />
        }
      >
        <Icon />
        {iconOnly ? null : label}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <Button
            type="button"
            variant={kind === "delete" ? "destructive" : "default"}
            disabled={pending}
            onClick={confirm}
          >
            {pending ? <Loader2 className="animate-spin" /> : <Icon />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
