"use client";

import { Loader2, Plus, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { createCostAction, updateCostAction } from "@/app/system/finance-actions";
import { CategoryField } from "@/components/finance/category-field";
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { FinanceCategory, Frequency } from "@/lib/finance";
import { costSchema } from "@/lib/schemas/finance";

export type CostDialogExisting = {
  id: string;
  name: string;
  amount: number;
  frequency: Frequency;
  category: FinanceCategory;
  /** "YYYY-MM-DD". */
  startDate: string;
  endDate: string | null;
  notes: string | null;
};

const FREQUENCY_HELP: Record<Frequency, string> = {
  ONE_TIME: "Paid once. Counted in the month of the date paid.",
  MONTHLY: "Paid every month. Counted in each month from the start date, until the end date if there is one.",
  YEARLY: "Paid every year. Spread evenly, a twelfth in each month, from the start date until the end date if there is one.",
};

/** Adds a system cost, or edits one: what, how much, how often, and when. */
export function CostDialog({ existing, trigger }: { existing?: CostDialogExisting; trigger: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [frequency, setFrequency] = useState<Frequency>(existing?.frequency ?? "MONTHLY");
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const prefix = existing ? `cost-${existing.id}` : "cost-new";

  function onOpenChange(next: boolean) {
    if (next) {
      setErrors({});
      setFormError(null);
      setFrequency(existing?.frequency ?? "MONTHLY");
    }
    setOpen(next);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    const parsed = costSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      if (existing) formData.set("costId", existing.id);
      const result = existing ? await updateCostAction(formData) : await createCostAction(formData);

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(existing ? "Cost updated." : "Cost added.");
      setOpen(false);
      router.refresh();
    });
  }

  const errorsOf = (field: string) => errors[field]?.map((message) => ({ message }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={trigger as React.ReactElement} />

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{existing ? `Edit ${existing.name}` : "Add a cost"}</DialogTitle>
          <DialogDescription>A cost of running the system, in Rwandan francs.</DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            <Field data-invalid={Boolean(errors.name)}>
              <FieldLabel htmlFor={`${prefix}-name`}>What it is</FieldLabel>
              <Input
                id={`${prefix}-name`}
                name="name"
                defaultValue={existing?.name}
                placeholder="Hosting, domain, SMS bundle…"
                aria-invalid={Boolean(errors.name)}
                autoFocus
              />
              <FieldError errors={errorsOf("name")} />
            </Field>

            <CategoryField id={`${prefix}-category`} defaultValue={existing?.category} errors={errors.category} />

            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.amount)}>
                <FieldLabel htmlFor={`${prefix}-amount`}>Amount (RWF)</FieldLabel>
                <Input
                  id={`${prefix}-amount`}
                  name="amount"
                  inputMode="numeric"
                  defaultValue={existing ? String(existing.amount) : ""}
                  placeholder="150,000"
                  className="tabular-nums"
                  aria-invalid={Boolean(errors.amount)}
                />
                <FieldError errors={errorsOf("amount")} />
              </Field>

              <Field data-invalid={Boolean(errors.frequency)}>
                <FieldLabel htmlFor={`${prefix}-frequency`}>How often</FieldLabel>
                <NativeSelect
                  id={`${prefix}-frequency`}
                  name="frequency"
                  value={frequency}
                  onChange={(event) => setFrequency(event.target.value as Frequency)}
                >
                  <option value="ONE_TIME">One-time</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="YEARLY">Yearly</option>
                </NativeSelect>
                <FieldError errors={errorsOf("frequency")} />
              </Field>
            </div>
            <FieldDescription>{FREQUENCY_HELP[frequency]}</FieldDescription>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.startDate)}>
                <FieldLabel htmlFor={`${prefix}-start`}>{frequency === "ONE_TIME" ? "Date paid" : "Starts"}</FieldLabel>
                <DateInput
                  id={`${prefix}-start`}
                  name="startDate"
                  defaultValue={existing?.startDate ?? ""}
                  aria-invalid={Boolean(errors.startDate)}
                />
                <FieldError errors={errorsOf("startDate")} />
              </Field>

              {frequency === "ONE_TIME" ? null : (
                <Field data-invalid={Boolean(errors.endDate)}>
                  <FieldLabel htmlFor={`${prefix}-end`}>
                    Ends <span className="text-muted-foreground">(optional)</span>
                  </FieldLabel>
                  <DateInput
                    id={`${prefix}-end`}
                    name="endDate"
                    defaultValue={existing?.endDate ?? ""}
                    aria-invalid={Boolean(errors.endDate)}
                  />
                  <FieldError errors={errorsOf("endDate")} />
                </Field>
              )}
            </div>

            <Field data-invalid={Boolean(errors.notes)}>
              <FieldLabel htmlFor={`${prefix}-notes`}>
                Notes <span className="text-muted-foreground">(optional)</span>
              </FieldLabel>
              <Textarea id={`${prefix}-notes`} name="notes" defaultValue={existing?.notes ?? ""} rows={2} />
              <FieldError errors={errorsOf("notes")} />
            </Field>
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : existing ? <Save /> : <Plus />}
              {existing ? "Save changes" : "Add cost"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
