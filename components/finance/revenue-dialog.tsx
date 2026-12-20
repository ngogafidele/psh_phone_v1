"use client";

import { Loader2, Plus, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { createRevenueAction, updateRevenueAction } from "@/app/system/finance-actions";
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
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { FinanceCategory } from "@/lib/finance";
import { revenueSchema } from "@/lib/schemas/finance";

export type RevenueDialogExisting = {
  id: string;
  amount: number;
  /** "YYYY-MM-DD". */
  receivedOn: string;
  description: string;
  category: FinanceCategory;
  schoolId: string | null;
};

/** Records money received, or edits a record: how much, when, what for, and from which school. */
export function RevenueDialog({
  schools,
  existing,
  trigger,
}: {
  schools: { id: string; name: string }[];
  existing?: RevenueDialogExisting;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const prefix = existing ? `revenue-${existing.id}` : "revenue-new";

  function onOpenChange(next: boolean) {
    if (next) {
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
    const parsed = revenueSchema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      if (existing) formData.set("revenueId", existing.id);
      const result = existing ? await updateRevenueAction(formData) : await createRevenueAction(formData);

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(existing ? "Payment updated." : "Payment recorded.");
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
          <DialogTitle>{existing ? "Edit payment" : "Record revenue"}</DialogTitle>
          <DialogDescription>Money received, in Rwandan francs, counted in the month it came in.</DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.amount)}>
                <FieldLabel htmlFor={`${prefix}-amount`}>Amount (RWF)</FieldLabel>
                <Input
                  id={`${prefix}-amount`}
                  name="amount"
                  inputMode="numeric"
                  defaultValue={existing ? String(existing.amount) : ""}
                  placeholder="300,000"
                  className="tabular-nums"
                  aria-invalid={Boolean(errors.amount)}
                  autoFocus
                />
                <FieldError errors={errorsOf("amount")} />
              </Field>

              <Field data-invalid={Boolean(errors.receivedOn)}>
                <FieldLabel htmlFor={`${prefix}-received`}>Received on</FieldLabel>
                <DateInput
                  id={`${prefix}-received`}
                  name="receivedOn"
                  defaultValue={existing?.receivedOn ?? ""}
                  aria-invalid={Boolean(errors.receivedOn)}
                />
                <FieldError errors={errorsOf("receivedOn")} />
              </Field>
            </div>

            <Field data-invalid={Boolean(errors.description)}>
              <FieldLabel htmlFor={`${prefix}-description`}>What it was for</FieldLabel>
              <Input
                id={`${prefix}-description`}
                name="description"
                defaultValue={existing?.description}
                placeholder="Subscription, Term 1 2026-2027"
                aria-invalid={Boolean(errors.description)}
              />
              <FieldError errors={errorsOf("description")} />
            </Field>

            <CategoryField id={`${prefix}-category`} defaultValue={existing?.category} errors={errors.category} />

            <Field data-invalid={Boolean(errors.schoolId)}>
              <FieldLabel htmlFor={`${prefix}-school`}>
                From school <span className="text-muted-foreground">(optional)</span>
              </FieldLabel>
              <NativeSelect id={`${prefix}-school`} name="schoolId" defaultValue={existing?.schoolId ?? ""}>
                <option value="">Not from a particular school</option>
                {schools.map((school) => (
                  <option key={school.id} value={school.id}>
                    {school.name}
                  </option>
                ))}
              </NativeSelect>
              <FieldError errors={errorsOf("schoolId")} />
            </Field>
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : existing ? <Save /> : <Plus />}
              {existing ? "Save changes" : "Record revenue"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
