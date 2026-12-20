"use client";

import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "@/lib/toast";
import type { Wording } from "@/lib/wording";

import { editClassDeductionAction } from "@/app/schools/[schoolId]/(workspace)/discipline/actions";
import {
  groupViolations,
  showRefusal,
  type ViolationOption,
} from "@/components/discipline/record-violation-dialog";
import { DateInput } from "@/components/shared/date-input";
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { DISCIPLINE_STARTING_POINTS, OTHER_REASON_OPTION } from "@/lib/discipline";
import { VIOLATION_CATEGORY_LABELS } from "@/lib/format";
import { editClassDeductionSchema } from "@/lib/schemas/discipline";

export type EditableClassDeduction = {
  id: string;
  students: number;
  /**
   * What the records say now. A value is null when they no longer agree on it
   * (some were edited on their own): its field then starts empty.
   */
  violationId: string | null;
  /** Points taken for a written reason instead of one of the violations. */
  isReason: boolean;
  points: number | null;
  /** "YYYY-MM-DD". */
  occurredAt: string | null;
  notes: string | null;
};

type FormProps = {
  schoolId: string;
  className: string;
  termName: string;
  /** The term's first day and the last day a date may take, "YYYY-MM-DD". */
  minDate: string;
  maxDate: string;
  deduction: EditableClassDeduction;
  /** Active violations, plus the records' own if it has been retired since. */
  violations: (ViolationOption & { retired?: boolean })[];
  wording: Wording;
};

/**
 * Edits what was recorded for a whole class (2026-11-12): the violation or
 * written reason, points, date and note, on every student's record from it
 * that still stands. For administrators and System Monitors; the server
 * decides again and keeps each record's change in its edit history.
 *
 * The form lives inside the dialog's content, which mounts on open, so it
 * always starts from the records as they are now.
 */
export function EditClassDeductionDialog(props: FormProps) {
  const [open, setOpen] = useState(false);
  const students = `${props.deduction.students} ${
    props.deduction.students === 1 ? "student" : "students"
  }`;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline">
            <Pencil /> Edit
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit for the {props.wording.class}</DialogTitle>
          <DialogDescription>
            {props.className} · {props.termName}. What you save here is written on
            the record of each of the {students} who still {props.deduction.students === 1 ? "has" : "have"} it,
            replacing any change made to one student&apos;s record. The change
            and who made it are kept with each record.
          </DialogDescription>
        </DialogHeader>

        <EditClassDeductionForm {...props} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

function EditClassDeductionForm({
  schoolId,
  className,
  minDate,
  maxDate,
  deduction,
  violations,
  onDone,
}: FormProps & { onDone: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [selected, setSelected] = useState(
    deduction.isReason ? OTHER_REASON_OPTION : (deduction.violationId ?? ""),
  );
  const [points, setPoints] = useState(deduction.points === null ? "" : String(deduction.points));
  const formRef = useRef<HTMLFormElement>(null);

  const chosen = violations.find((violation) => violation.id === selected);
  /** A written reason instead of one of the school's violations. */
  const other = selected === OTHER_REASON_OPTION;

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    const parsed = editClassDeductionSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    // The server enforces this too; checking here just answers sooner.
    if (chosen && parsed.data.pointsDeducted > chosen.defaultDeduction) {
      setErrors({ pointsDeducted: [`Enter ${chosen.defaultDeduction} or fewer.`] });
      return;
    }

    startTransition(async () => {
      const result = await editClassDeductionAction(schoolId, deduction.id, formData).catch(
        () => ({
          ok: false as const,
          error: "The change could not be saved. Try again.",
          fieldErrors: undefined,
        }),
      );

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        showRefusal(formRef.current, result.error);
        return;
      }

      toast.success(
        `Saved on ${result.students} ${
          result.students === 1 ? "student's record" : "students' records"
        } in ${className}.`,
      );

      onDone();
      router.refresh();
    });
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate>
      <FieldGroup>
        {formError ? (
          <Callout tone="danger" role="alert">
            {formError}
          </Callout>
        ) : null}

        <Field data-invalid={Boolean(errors.violationId)}>
          <FieldLabel htmlFor="editClassViolationId">Violation or reason</FieldLabel>
          <NativeSelect
            id="editClassViolationId"
            name="violationId"
            value={selected}
            onChange={(event) => {
              const id = event.target.value;
              setSelected(id);
              // A different violation starts again from its own deduction.
              const next = violations.find((violation) => violation.id === id);
              setPoints(next ? String(next.defaultDeduction) : "");
            }}
            aria-invalid={Boolean(errors.violationId)}
          >
            <option value="" disabled>
              Choose a violation or another reason
            </option>
            <option value={OTHER_REASON_OPTION}>Another reason (write it below)</option>
            {/* By category, as when recording (DI-24). */}
            {groupViolations(violations).map((group) => (
              <optgroup key={group.category} label={group.label}>
                {group.items.map((violation) => (
                  <option key={violation.id} value={violation.id}>
                    {violation.name} · −{violation.defaultDeduction}
                    {violation.retired ? " (retired)" : ""}
                  </option>
                ))}
              </optgroup>
            ))}
          </NativeSelect>
          <FieldError errors={errors.violationId?.map((message) => ({ message }))} />
          {chosen ? (
            <FieldDescription>{VIOLATION_CATEGORY_LABELS[chosen.category]}</FieldDescription>
          ) : selected === "" ? (
            <FieldDescription>
              The students&apos; records no longer name the same violation. Choose
              the one they should all have.
            </FieldDescription>
          ) : null}
        </Field>

        <Field data-invalid={Boolean(errors.pointsDeducted)}>
          <FieldLabel htmlFor="editClassPointsDeducted">
            Points to deduct from each student
          </FieldLabel>
          <Input
            id="editClassPointsDeducted"
            name="pointsDeducted"
            type="number"
            inputMode="numeric"
            min={other ? 1 : 0}
            max={other ? DISCIPLINE_STARTING_POINTS : chosen?.defaultDeduction}
            step={1}
            value={points}
            onChange={(event) => setPoints(event.target.value)}
            aria-invalid={Boolean(errors.pointsDeducted)}
            className="w-28"
          />
          <FieldError errors={errors.pointsDeducted?.map((message) => ({ message }))} />
          <FieldDescription>
            {chosen
              ? `Normally ${chosen.defaultDeduction} ${
                  chosen.defaultDeduction === 1 ? "point" : "points"
                }. You can lower it, down to 0, but not raise it.`
              : other
                ? `From 1 to ${DISCIPLINE_STARTING_POINTS} points.`
                : "Choose a violation or another reason first."}
            {deduction.points === null ? " The students' records differ now." : ""}
          </FieldDescription>
        </Field>

        <Field data-invalid={Boolean(errors.occurredAt)}>
          <FieldLabel htmlFor="editClassOccurredAt">Date</FieldLabel>
          <DateInput
            id="editClassOccurredAt"
            name="occurredAt"
            min={minDate}
            max={maxDate}
            defaultValue={deduction.occurredAt ?? undefined}
            aria-invalid={Boolean(errors.occurredAt)}
          />
          <FieldError errors={errors.occurredAt?.map((message) => ({ message }))} />
          <FieldDescription>Within the current term, and not after today.</FieldDescription>
        </Field>

        <Field data-invalid={Boolean(errors.notes)}>
          <FieldLabel htmlFor="editClassNotes">
            {other ? (
              "Reason"
            ) : (
              <>
                Notes <span className="text-muted-foreground">(optional)</span>
              </>
            )}
          </FieldLabel>
          <Input
            id="editClassNotes"
            name="notes"
            maxLength={500}
            defaultValue={deduction.notes ?? ""}
            placeholder={other ? "For example, Deliberation" : undefined}
            aria-invalid={Boolean(errors.notes)}
          />
          <FieldError errors={errors.notes?.map((message) => ({ message }))} />
          <FieldDescription>
            {other
              ? "Why the points are taken. Written on every student's record and discipline report."
              : "Written on every student's record. Left empty, any note on them is removed."}
          </FieldDescription>
        </Field>
      </FieldGroup>

      <DialogFooter className="mt-6">
        <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
          Cancel
        </DialogClose>
        <Button type="submit" pending={pending} pendingLabel="Saving…">
          <Pencil />
          Save for {deduction.students} {deduction.students === 1 ? "student" : "students"}
        </Button>
      </DialogFooter>
    </form>
  );
}
