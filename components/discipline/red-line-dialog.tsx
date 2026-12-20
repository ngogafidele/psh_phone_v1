"use client";

import { Loader2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { setRedLineAction } from "@/app/schools/[schoolId]/(workspace)/discipline/actions";
import { Callout } from "@/components/shared/callout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";
import { RED_LINE_MAX, RED_LINE_MIN } from "@/lib/discipline";
import { redLineSchema } from "@/lib/schemas/discipline";
import { toast } from "@/lib/toast";

/**
 * Sets or clears the school's red line (2026-11-28). Administrators and
 * System Monitors; the action decides again.
 */
export function RedLineDialog({
  schoolId,
  redLine,
}: {
  schoolId: string;
  redLine: number | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [enabled, setEnabled] = useState(redLine !== null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  function onOpenChange(next: boolean) {
    // Each opening starts from what is saved, not from an abandoned edit.
    if (next) {
      setEnabled(redLine !== null);
      setErrors({});
      setFormError(null);
    }

    setOpen(next);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    const parsed = redLineSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      const result = await setRedLineAction(schoolId, formData);

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(
        parsed.data.redLine === null
          ? "Red line switched off."
          : `Red line set at ${parsed.data.redLine} points.`,
      );
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <Pencil /> {redLine === null ? "Set red line" : "Change"}
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Red line</DialogTitle>
          <DialogDescription>
            The points a student must not go under in a term. A student below it
            needs a decision by the school.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            <Field orientation="horizontal">
              <Checkbox
                id="enabled"
                name="enabled"
                checked={enabled}
                onCheckedChange={(checked) => setEnabled(checked === true)}
              />
              <FieldLabel htmlFor="enabled">
                Use a red line
                <FieldDescription>
                  Unticked, the school has no red line.
                </FieldDescription>
              </FieldLabel>
            </Field>

            <Field data-invalid={Boolean(errors.redLine)} data-disabled={!enabled}>
              <FieldLabel htmlFor="redLine">Red line (points)</FieldLabel>
              <Input
                id="redLine"
                name="redLine"
                type="number"
                inputMode="numeric"
                min={RED_LINE_MIN}
                max={RED_LINE_MAX}
                defaultValue={redLine ?? 20}
                disabled={!enabled}
                aria-invalid={Boolean(errors.redLine)}
                aria-describedby="redLine-hint"
              />
              <FieldDescription id="redLine-hint">
                From {RED_LINE_MIN} to {RED_LINE_MAX}, out of {DISCIPLINE_STARTING_POINTS}. A student
                on the line is fine; one under it is below.
              </FieldDescription>
              <FieldError errors={errors.redLine?.map((message) => ({ message }))} />
            </Field>
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
