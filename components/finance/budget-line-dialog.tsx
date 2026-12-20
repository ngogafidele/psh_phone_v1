"use client";

import { Loader2, Plus, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { createBudgetLineAction, updateBudgetLineAction } from "@/app/system/budget-actions";
import { CategoryField } from "@/components/finance/category-field";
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
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { FinanceCategory } from "@/lib/finance";

export type BudgetLineDialogExisting = {
  id: string;
  category: FinanceCategory;
  description: string | null;
  amount: number;
  schoolId: string | null;
};

/**
 * Adds a line to a period's budget, or edits one: a planned cost or expected
 * revenue, its category, amount and optional details. Expected revenue may
 * name the school that will pay. The kind and the period are fixed.
 */
export function BudgetLineDialog({
  period,
  periodLabel,
  kind,
  schools,
  existing,
  trigger,
}: {
  /** The period's slug, e.g. "sep-dec-2026". */
  period: string;
  periodLabel: string;
  kind: "COST" | "REVENUE";
  schools: { id: string; name: string }[];
  existing?: BudgetLineDialogExisting;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const prefix = existing ? `budget-${existing.id}` : `budget-new-${kind.toLowerCase()}`;
  const isCost = kind === "COST";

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
    if (existing) formData.set("lineId", existing.id);
    else {
      formData.set("period", period);
      formData.set("kind", kind);
    }

    startTransition(async () => {
      const result = existing ? await updateBudgetLineAction(formData) : await createBudgetLineAction(formData);

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(existing ? "Budget line updated." : "Budget line added.");
      setOpen(false);
      router.refresh();
    });
  }

  const errorsOf = (field: string) => errors[field]?.map((message) => ({ message }));
  const title = existing
    ? isCost
      ? "Edit planned cost"
      : "Edit expected revenue"
    : isCost
      ? "Plan a cost"
      : "Expect revenue";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={trigger as React.ReactElement} />

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {isCost ? "What you plan to spend" : "What you expect to receive"} in {periodLabel}, in Rwandan francs. It is
            compared with the actual figures of the same category.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <CategoryField id={`${prefix}-category`} defaultValue={existing?.category} errors={errors.category} />

              <Field data-invalid={Boolean(errors.amount)}>
                <FieldLabel htmlFor={`${prefix}-amount`}>Amount (RWF)</FieldLabel>
                <Input
                  id={`${prefix}-amount`}
                  name="amount"
                  inputMode="numeric"
                  defaultValue={existing ? String(existing.amount) : ""}
                  placeholder={isCost ? "150,000" : "2,000,000"}
                  className="tabular-nums"
                  aria-invalid={Boolean(errors.amount)}
                />
                <FieldError errors={errorsOf("amount")} />
              </Field>
            </div>

            <Field data-invalid={Boolean(errors.description)}>
              <FieldLabel htmlFor={`${prefix}-description`}>
                Details <span className="text-muted-foreground">(optional)</span>
              </FieldLabel>
              <Input
                id={`${prefix}-description`}
                name="description"
                defaultValue={existing?.description ?? ""}
                placeholder={isCost ? "Contabo VPS, 4 months" : "Term 1 subscriptions"}
                aria-invalid={Boolean(errors.description)}
              />
              <FieldError errors={errorsOf("description")} />
            </Field>

            {isCost ? null : (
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
            )}
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : existing ? <Save /> : <Plus />}
              {existing ? "Save changes" : isCost ? "Add cost" : "Add revenue"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
