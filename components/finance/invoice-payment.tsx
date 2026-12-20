"use client";

import { CircleCheck, Loader2, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { markInvoicePaidAction, undoInvoicePaidAction } from "@/app/system/invoice-actions";
import { Callout } from "@/components/shared/callout";
import { DateInput } from "@/components/shared/date-input";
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
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { toast } from "@/lib/toast";

/**
 * Marks an invoice paid on a date (today by default, never in the future).
 * A status only: the payment is recorded as revenue separately, by hand.
 */
export function MarkPaidDialog({ invoiceId, number, today }: { invoiceId: string; number: string; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  function onOpenChange(next: boolean) {
    if (next) {
      setErrors({});
      setFormError(null);
    }
    setOpen(next);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set("invoiceId", invoiceId);

    startTransition(async () => {
      const result = await markInvoicePaidAction(formData);
      if (!result.ok) {
        setFormError(result.fieldErrors ? null : result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }
      toast.success(`Invoice ${number} marked paid.`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <CircleCheck /> Mark paid
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Mark {number} paid</DialogTitle>
          <DialogDescription>
            The day the school paid. Record the money under Revenue on the Finances page as well: this does not.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}
            <Field data-invalid={Boolean(errors.paidOn)}>
              <FieldLabel htmlFor={`paid-${invoiceId}`}>Paid on</FieldLabel>
              <DateInput
                id={`paid-${invoiceId}`}
                name="paidOn"
                defaultValue={today}
                max={today}
                aria-invalid={Boolean(errors.paidOn)}
              />
              <FieldError errors={errors.paidOn?.map((message) => ({ message }))} />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <CircleCheck />}
              Mark paid
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Takes the paid status off an invoice, confirmed; the history keeps both. */
export function UndoPaidButton({ invoiceId, number }: { invoiceId: string; number: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      const result = await undoInvoicePaidAction(invoiceId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Invoice ${number} is unpaid again.`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <Undo2 /> Undo paid
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Mark {number} unpaid?</DialogTitle>
          <DialogDescription>
            It shows as unpaid, or overdue once past its due date. Revenue already recorded for it is not changed.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Keep it paid</DialogClose>
          <Button type="button" onClick={confirm} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Undo2 />}
            Mark unpaid
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
