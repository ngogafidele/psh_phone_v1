"use client";

import { Loader2, UserCog } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import type { ChangeStaffRoleResult } from "@/app/schools/[schoolId]/(workspace)/staff/actions";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/shared/callout";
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
import { SCHOOL_ROLE_LABELS } from "@/lib/format";
import { SchoolRole } from "@/lib/generated/prisma/enums";
import { cn } from "@/lib/utils";

const ROLE_DESCRIPTIONS: Record<SchoolRole, string> = {
  [SchoolRole.STAFF]:
    "Day-to-day work: students, discipline, permissions, and their own staff profile.",
  [SchoolRole.SCHOOL_ADMIN]:
    "Full control of this school: every staff profile, adding staff and changing roles, Messaging and the SMS wallet, settings and records.",
};

/**
 * Switches a login between Staff and School Administrator in this school.
 *
 * `change` is a Server Action already bound to the school and staff record on
 * the server page; only the chosen role travels from here, and the action
 * re-checks everything.
 */
export function ChangeRoleDialog({
  name,
  currentRole,
  change,
}: {
  name: string;
  currentRole: SchoolRole;
  change: (role: string) => Promise<ChangeStaffRoleResult>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<SchoolRole>(currentRole);

  function save() {
    setError(null);

    startTransition(async () => {
      const result = await change(role);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success(`${name} is now ${SCHOOL_ROLE_LABELS[result.role]}.`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setError(null);
          setRole(currentRole);
        }
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <UserCog /> Change role
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Change {name}&apos;s role</DialogTitle>
          <DialogDescription>
            Applies to this school only, and takes effect on their next page.
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <Callout tone="danger" role="alert">
            {error}
          </Callout>
        ) : null}

        <fieldset className="space-y-2">
          <legend className="sr-only">Role</legend>
          {[SchoolRole.STAFF, SchoolRole.SCHOOL_ADMIN].map((value) => (
            <label
              key={value}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2.5 ring-1 ring-border transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
                role === value && "bg-secondary ring-2 ring-primary/50",
              )}
            >
              <input
                type="radio"
                name="role"
                value={value}
                checked={role === value}
                onChange={() => setRole(value)}
                className="mt-1 accent-primary"
              />
              <span className="space-y-0.5">
                <span className="block text-sm font-medium">
                  {SCHOOL_ROLE_LABELS[value]}
                  {value === currentRole ? (
                    <span className="font-normal text-muted-foreground"> (current)</span>
                  ) : null}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {ROLE_DESCRIPTIONS[value]}
                </span>
              </span>
            </label>
          ))}
        </fieldset>

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>
            Cancel
          </DialogClose>
          <Button
            type="button"
            onClick={save}
            disabled={pending || role === currentRole}
          >
            {pending ? <Loader2 className="animate-spin" /> : <UserCog />}
            Save role
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
