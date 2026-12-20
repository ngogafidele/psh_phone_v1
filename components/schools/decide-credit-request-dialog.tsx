"use client";

import { Check, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { decideCreditRequestAction } from "@/app/system/sms-actions";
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { creditDecisionSchema } from "@/lib/schemas/messaging";

type Decision = "approve" | "reject";

/**
 * One school's request, decided. Approving starts from the amount asked and
 * may be changed; rejecting needs a reason the school will read.
 */
export function DecideCreditRequestDialog({
  requestId,
  schoolName,
  requestedQuantity,
  decision,
  balance,
}: {
  requestId: string;
  schoolName: string;
  requestedQuantity: number;
  decision: Decision;
  /** The school's wallet now, for "wallet becomes" (SM-04). */
  balance?: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const approving = decision === "approve";
  const [granted, setGranted] = useState(String(requestedQuantity));
  const grantedAmount = Number(granted);
  const after =
    balance !== undefined && Number.isInteger(grantedAmount) && grantedAmount > 0
      ? balance + grantedAmount
      : null;

  function reset() {
    setErrors({});
    setFormError(null);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    reset();

    const formData = new FormData(event.currentTarget);
    formData.set("requestId", requestId);
    formData.set("decision", decision);

    const parsed = creditDecisionSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      const result = await decideCreditRequestAction(formData);

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(
        result.decision === "approve"
          ? `${result.granted.toLocaleString("en-GB")} SMS added to ${schoolName}'s wallet.`
          : `Request from ${schoolName} rejected.`,
      );
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger
        render={
          <Button
            size="sm"
            variant={approving ? "default" : "destructive"}
            aria-label={`${approving ? "Approve" : "Reject"} ${schoolName}'s request`}
          />
        }
      >
        {approving ? <Check /> : <X />}
        {approving ? "Approve" : "Reject"}
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {approving ? "Approve" : "Reject"} {schoolName}&apos;s request
          </DialogTitle>
          <DialogDescription>
            They asked for {requestedQuantity.toLocaleString("en-GB")} SMS.{" "}
            {approving
              ? "Grant that, or a different amount. It is added to their wallet straight away."
              : "Nothing is added to their wallet. They will see your reason."}
          </DialogDescription>
        </DialogHeader>

        {formError ? (
          <Callout tone="danger" role="alert">
            {formError}
          </Callout>
        ) : null}

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {approving ? (
              <Field data-invalid={Boolean(errors.approvedQuantity)}>
                <FieldLabel htmlFor={`grant-${requestId}`}>SMS to grant</FieldLabel>
                <Input
                  id={`grant-${requestId}`}
                  name="approvedQuantity"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  value={granted}
                  onChange={(event) => setGranted(event.target.value)}
                  aria-invalid={Boolean(errors.approvedQuantity)}
                />
                {after !== null ? (
                  <FieldDescription aria-live="polite">
                    {balance!.toLocaleString("en-GB")} SMS in their wallet now; it becomes{" "}
                    {after.toLocaleString("en-GB")}.
                  </FieldDescription>
                ) : null}
                <FieldError
                  errors={errors.approvedQuantity?.map((message) => ({ message }))}
                />
              </Field>
            ) : null}

            <Field data-invalid={Boolean(errors.decisionNote)}>
              <FieldLabel htmlFor={`note-${requestId}`}>
                {approving ? (
                  <>
                    Note to the school <span className="text-muted-foreground">(optional)</span>
                  </>
                ) : (
                  "Reason"
                )}
              </FieldLabel>
              <Textarea
                id={`note-${requestId}`}
                name="decisionNote"
                rows={3}
                aria-invalid={Boolean(errors.decisionNote)}
              />
              <FieldError errors={errors.decisionNote?.map((message) => ({ message }))} />
            </Field>
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
              Cancel
            </DialogClose>
            <Button
              type="submit"
              variant={approving ? "default" : "destructive-solid"}
              pending={pending}
              pendingLabel={approving ? "Approving…" : "Rejecting…"}
            >
              {approving ? <Check /> : <X />}
              {approving
                ? Number.isInteger(grantedAmount) && grantedAmount > 0
                  ? `Grant ${grantedAmount.toLocaleString("en-GB")} SMS`
                  : "Approve"
                : "Reject request"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
