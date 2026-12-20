"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  createViolationAction,
  updateViolationAction,
  type ActionResult,
} from "@/app/schools/[schoolId]/(workspace)/discipline/actions";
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { VIOLATION_CATEGORY_LABELS } from "@/lib/format";
import { ViolationCategory } from "@/lib/generated/prisma/enums";
import { violationSchema } from "@/lib/schemas/discipline";

export function ViolationDialog({
  schoolId,
  existing,
  trigger,
  decisions = [],
}: {
  schoolId: string;
  existing?: {
    id: string;
    name: string;
    category: ViolationCategory;
    defaultDeduction: number;
    description: string | null;
    isActive: boolean;
    decisionTypeId?: string | null;
  };
  trigger: React.ReactNode;
  /** The school's active decisions, for "Comes with a decision" (2026-11-28). */
  decisions?: { id: string; name: string; expelsStudent: boolean }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const editing = Boolean(existing);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    const parsed = violationSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      let result: ActionResult;

      if (existing) {
        formData.set("violationId", existing.id);
        result = await updateViolationAction(schoolId, formData);
      } else {
        result = await createViolationAction(schoolId, formData);
      }

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(editing ? "Violation updated." : "Violation added.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger as React.ReactElement} />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editing ? "Edit violation" : "Add violation"}
          </DialogTitle>
          <DialogDescription>
            {editing
              ? "Changes apply to future records. Points already recorded stay as they were."
              : "Define an offence and what it costs. Each school sets its own."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            <Field data-invalid={Boolean(errors.name)}>
              <FieldLabel htmlFor="name">Violation</FieldLabel>
              <Input
                id="name"
                name="name"
                defaultValue={existing?.name}
                placeholder="Late to School"
                aria-invalid={Boolean(errors.name)}
                autoFocus
              />
              <FieldError errors={errors.name?.map((message) => ({ message }))} />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.category)}>
                <FieldLabel htmlFor="category">Category</FieldLabel>
                <NativeSelect
                  id="category"
                  name="category"
                  defaultValue={existing?.category ?? ViolationCategory.BEHAVIOR}
                  aria-invalid={Boolean(errors.category)}
                >
                  {Object.values(ViolationCategory).map((value) => (
                    <option key={value} value={value}>
                      {VIOLATION_CATEGORY_LABELS[value]}
                    </option>
                  ))}
                </NativeSelect>
                <FieldError
                  errors={errors.category?.map((message) => ({ message }))}
                />
              </Field>

              <Field data-invalid={Boolean(errors.defaultDeduction)}>
                <FieldLabel htmlFor="defaultDeduction">
                  Points deducted
                </FieldLabel>
                <Input
                  id="defaultDeduction"
                  name="defaultDeduction"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={40}
                  defaultValue={existing?.defaultDeduction ?? 2}
                  aria-invalid={Boolean(errors.defaultDeduction)}
                />
                <FieldError
                  errors={errors.defaultDeduction?.map((message) => ({
                    message,
                  }))}
                />
              </Field>
            </div>

            <Field data-invalid={Boolean(errors.decisionTypeId)}>
              <FieldLabel htmlFor="decisionTypeId">
                Comes with a decision{" "}
                <span className="text-muted-foreground">(optional)</span>
              </FieldLabel>
              <NativeSelect
                id="decisionTypeId"
                name="decisionTypeId"
                defaultValue={existing?.decisionTypeId ?? ""}
                aria-invalid={Boolean(errors.decisionTypeId)}
                aria-describedby="decisionTypeId-hint"
              >
                <option value="">None — points only</option>
                {decisions.map((decision) => (
                  <option key={decision.id} value={decision.id}>
                    {decision.name}
                    {decision.expelsStudent ? " · expels" : ""}
                  </option>
                ))}
              </NativeSelect>
              <FieldDescription id="decisionTypeId-hint">
                {decisions.length === 0
                  ? "Add the school's decisions under Decisions on this page first."
                  : "Recording this violation also proposes the decision; an administrator confirms it. The points are deducted as usual."}
              </FieldDescription>
              <FieldError errors={errors.decisionTypeId?.map((message) => ({ message }))} />
            </Field>

            <Field>
              <FieldLabel htmlFor="description">
                Description{" "}
                <span className="text-muted-foreground">(optional)</span>
              </FieldLabel>
              <Input
                id="description"
                name="description"
                defaultValue={existing?.description ?? ""}
              />
            </Field>

            <Field orientation="horizontal">
              <Checkbox
                id="isActive"
                name="isActive"
                defaultChecked={existing?.isActive ?? true}
              />
              <FieldLabel htmlFor="isActive">
                Active
                <FieldDescription>
                  Inactive violations cannot be recorded, but past records keep
                  resolving.
                </FieldDescription>
              </FieldLabel>
            </Field>
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Plus />}
              {editing ? "Save changes" : "Add violation"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
