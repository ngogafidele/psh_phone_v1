"use client";

import { Loader2, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { addMonitorAction, type AddMonitorResult } from "@/app/system/account-actions";
import { AccountLinkPanel } from "@/components/shared/account-link-panel";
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

type Done = Extract<AddMonitorResult, { ok: true }>;

/**
 * Makes someone a System Monitor. A new email gets a new account and a setup
 * link; an email that already has an account is
 * promoted, keeping its password, and its school memberships end.
 */
export function AddMonitorDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  function reset() {
    setErrors({});
    setFormError(null);
    setDone(null);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      const result = await addMonitorAction(formData);

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      setDone(result);
      toast.success(`${result.name} is now a System Monitor.`);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <UserPlus />
        Add System Monitor
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add a System Monitor</DialogTitle>
          <DialogDescription>
            A System Monitor sees and manages every school, and can add or switch
            off other System Monitors.
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="space-y-4">
            <div className="rounded-lg bg-secondary px-3 py-2 text-sm">
              <p className="text-muted-foreground">System Monitor</p>
              <p className="font-medium">{done.name}</p>
              <p className="text-muted-foreground">{done.email}</p>
            </div>

            {done.setupLink ? (
              <AccountLinkPanel
                link={done.setupLink}
                delivery={done.delivery}
                holder="them"
                viewer="monitor"
              />
            ) : (
              <p className="rounded-lg border border-info/25 bg-info-soft px-3 py-2 text-sm text-info-strong">
                That address already had an account, so it was made a System
                Monitor. Its own password still applies.
                {done.endedMemberships.length > 0
                  ? ` Its membership of ${done.endedMemberships.join(", ")} ended, since a System Monitor reaches every school without one.`
                  : ""}
              </p>
            )}

            <DialogFooter>
              <DialogClose render={<Button type="button" />}>Done</DialogClose>
            </DialogFooter>
          </div>
        ) : (
          <>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            <form onSubmit={onSubmit} noValidate>
              <FieldGroup>
                <Field data-invalid={Boolean(errors.email)}>
                  <FieldLabel htmlFor="monitor-email">Email</FieldLabel>
                  <Input
                    id="monitor-email"
                    name="email"
                    type="email"
                    autoComplete="off"
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby="monitor-email-help"
                  />
                  <FieldDescription id="monitor-email-help">
                    If this address already has an account, it becomes a System
                    Monitor and keeps its password, and its school memberships
                    end: a monitor reaches every school without one.
                  </FieldDescription>
                  <FieldError errors={errors.email?.map((message) => ({ message }))} />
                </Field>

                <Field data-invalid={Boolean(errors.name)}>
                  <FieldLabel htmlFor="monitor-name">Name</FieldLabel>
                  <Input id="monitor-name" name="name" aria-invalid={Boolean(errors.name)} />
                  <FieldDescription>
                    Needed for a new account. If the email already has one, it
                    keeps its own name.
                  </FieldDescription>
                  <FieldError errors={errors.name?.map((message) => ({ message }))} />
                </Field>
              </FieldGroup>

              <DialogFooter className="mt-6">
                <DialogClose render={<Button type="button" variant="outline" />}>
                  Cancel
                </DialogClose>
                <Button type="submit" disabled={pending}>
                  {pending ? <Loader2 className="animate-spin" /> : <UserPlus />}
                  Add
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
