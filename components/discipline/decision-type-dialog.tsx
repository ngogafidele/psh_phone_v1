"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  createDecisionTypeAction,
  updateDecisionTypeAction,
  type DecisionActionResult,
} from "@/app/schools/[schoolId]/(workspace)/discipline/decision-actions";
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
import { decisionTypeSchema } from "@/lib/schemas/discipline";
import { toast } from "@/lib/toast";
import type { Wording } from "@/lib/wording";

/**
 * Adds or edits one of the school's decisions below the red line
 * (2026-11-28). Administrators and System Monitors; the action decides again.
 */
export function DecisionTypeDialog({
  schoolId,
  existing,
  trigger,
  wording,
}: {
  schoolId: string;
  existing?: {
    id: string;
    name: string;
    description: string | null;
    expelsStudent: boolean;
    needsDates: boolean;
    isActive: boolean;
  };
  trigger: React.ReactElement;
  wording: Wording;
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
    const parsed = decisionTypeSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      let result: DecisionActionResult;

      if (existing) {
        formData.set("decisionTypeId", existing.id);
        result = await updateDecisionTypeAction(schoolId, formData);
      } else {
        result = await createDecisionTypeAction(schoolId, formData);
      }

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(editing ? "Decision updated." : "Decision added.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit decision" : "Add decision"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Changes apply to decisions taken from now on. Decisions already taken stay as they were."
              : "A decision the school can take for a student below the red line. Each school sets its own."}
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
              <FieldLabel htmlFor="decision-name">Decision</FieldLabel>
              <Input
                id="decision-name"
                name="name"
                defaultValue={existing?.name}
                placeholder="Parents summoned"
                aria-invalid={Boolean(errors.name)}
                autoFocus
              />
              <FieldError errors={errors.name?.map((message) => ({ message }))} />
            </Field>

            <Field>
              <FieldLabel htmlFor="decision-description">
                Description <span className="text-muted-foreground">(optional)</span>
              </FieldLabel>
              <Input
                id="decision-description"
                name="description"
                defaultValue={existing?.description ?? ""}
              />
            </Field>

            <Field orientation="horizontal">
              <Checkbox
                id="decision-needsDates"
                name="needsDates"
                defaultChecked={existing?.needsDates ?? false}
              />
              <FieldLabel htmlFor="decision-needsDates">
                Needs dates
                <FieldDescription>
                  The decider enters a start and end date, as for a suspension.
                </FieldDescription>
              </FieldLabel>
            </Field>

            <Field orientation="horizontal">
              <Checkbox
                id="decision-expelsStudent"
                name="expelsStudent"
                defaultChecked={existing?.expelsStudent ?? false}
              />
              <FieldLabel htmlFor="decision-expelsStudent">
                Expels the student
                <FieldDescription>
                  Taking it sets the student to Expelled and takes them out of
                  their {wording.class}. They can no longer be enrolled or given violations.
                </FieldDescription>
              </FieldLabel>
            </Field>

            <Field orientation="horizontal">
              <Checkbox
                id="decision-isActive"
                name="isActive"
                defaultChecked={existing?.isActive ?? true}
              />
              <FieldLabel htmlFor="decision-isActive">
                Active
                <FieldDescription>
                  Retired decisions cannot be taken, but decisions already taken keep them.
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
              {editing ? "Save changes" : "Add decision"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
