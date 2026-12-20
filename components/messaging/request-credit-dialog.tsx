"use client";

import { Loader2, WalletCards } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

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
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { requestCreditAction } from "@/lib/actions/messaging";
import { creditRequestSchema } from "@/lib/schemas/messaging";

/** Administrators ask the System Monitor for SMS for the school's wallet. */
export function RequestCreditDialog({
  schoolId,
  primary = false,
}: {
  schoolId: string;
  /** The main action: when the wallet is empty (MS-02). */
  primary?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  function reset() {
    setErrors({});
    setFormError(null);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    reset();

    const formData = new FormData(event.currentTarget);
    const parsed = creditRequestSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      const result = await requestCreditAction(schoolId, formData);

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success("Request sent. The System Monitor will review it.");
      setOpen(false);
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
      <DialogTrigger render={<Button variant={primary ? "default" : "outline"} />}>
        <WalletCards />
        Request messages
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Request messages</DialogTitle>
          <DialogDescription>
            Ask the System Monitor for SMS for this school&apos;s wallet. One SMS
            is up to 160 characters; a longer message uses one for each part.
          </DialogDescription>
        </DialogHeader>

        {formError ? (
          <Callout tone="danger" role="alert">
            {formError}
          </Callout>
        ) : null}

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <Field data-invalid={Boolean(errors.quantity)}>
              <FieldLabel htmlFor="credit-quantity">Number of SMS</FieldLabel>
              <Input
                id="credit-quantity"
                name="quantity"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                placeholder="500"
                aria-invalid={Boolean(errors.quantity)}
              />
              <FieldError errors={errors.quantity?.map((message) => ({ message }))} />
            </Field>

            <Field data-invalid={Boolean(errors.note)}>
              <FieldLabel htmlFor="credit-note">
                Reason <span className="text-muted-foreground">(optional)</span>
              </FieldLabel>
              <Textarea
                id="credit-note"
                name="note"
                rows={3}
                placeholder="End-of-term reports to every parent"
                aria-invalid={Boolean(errors.note)}
              />
              <FieldError errors={errors.note?.map((message) => ({ message }))} />
            </Field>
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <WalletCards />}
              Send request
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
