"use client";

import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { editDisciplineRecordAction } from "@/app/schools/[schoolId]/(workspace)/discipline/actions";
import {
  groupViolations,
  showRefusal,
  type ViolationOption,
} from "@/components/discipline/record-violation-dialog";
import { SmsEditor } from "@/components/messaging/sms-editor";
import { Callout } from "@/components/shared/callout";
import { DateInput } from "@/components/shared/date-input";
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
import { NativeSelect } from "@/components/ui/native-select";
import { previewViolationNoticeAction } from "@/lib/actions/notice-texts";
import { VIOLATION_CATEGORY_LABELS } from "@/lib/format";
import { editRecordSchema } from "@/lib/schemas/discipline";

export type EditableRecord = {
  id: string;
  violationId: string;
  pointsDeducted: number;
  /** "YYYY-MM-DD". */
  occurredAt: string;
  notes: string | null;
};

/**
 * Edits one discipline record: violation, points, date and notes, within the
 * current term (2026-10-27). Offered to its recorder, administrators and
 * System Monitors; the server decides again, keeps every edit, and caps the
 * points at the chosen violation's deduction as recording does.
 *
 * The form lives inside the dialog's content, which mounts on open, so it
 * always starts from the record as it is now.
 */
export function EditRecordDialog({
  label,
  ...props
}: FormProps & {
  /** For the icon button: what is being edited. */
  label: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="ghost" size="icon-xs" aria-label={label} title="Edit">
            <Pencil />
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit this violation</DialogTitle>
          <DialogDescription>
            {props.studentName} · {props.termName}. The change and who made it
            are kept with the record.
          </DialogDescription>
        </DialogHeader>

        <EditRecordForm {...props} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

type FormProps = {
  schoolId: string;
  studentName: string;
  termName: string;
  /** The term's first day and the last day a date may take, "YYYY-MM-DD". */
  minDate: string;
  maxDate: string;
  record: EditableRecord;
  /** Active violations, plus the record's own if it has been retired since. */
  violations: (ViolationOption & { retired?: boolean })[];
  /** Messaging on, Parent 1 texted about this record before, and a number on file. */
  canTextCorrection: boolean;
  /** Administrators and System Monitors see and may edit the corrected text. */
  canEditSms: boolean;
};

function EditRecordForm({
  schoolId,
  record,
  violations,
  minDate,
  maxDate,
  canTextCorrection,
  canEditSms,
  onDone,
}: FormProps & { onDone: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [selected, setSelected] = useState(record.violationId);
  const [points, setPoints] = useState(String(record.pointsDeducted));
  const [notify, setNotify] = useState(false);
  /** The administrator's own wording, or null for the standard text. */
  const [smsBody, setSmsBody] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const notifyId = useId();

  /**
   * The corrected text, from the form as it is now, or the record's last
   * edited wording unless `fresh` (Start again).
   */
  function loadPreview(fresh: boolean) {
    const formData = new FormData(formRef.current ?? undefined);
    formData.set("recordId", record.id);
    if (fresh) formData.set("fresh", "true");

    return previewViolationNoticeAction(schoolId, formData);
  }

  const chosen = violations.find((violation) => violation.id === selected);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    formData.set("recordId", record.id);
    formData.set("notifyGuardian", canTextCorrection && notify ? "true" : "false");
    if (canTextCorrection && notify && smsBody !== null) formData.set("smsBody", smsBody);

    const parsed = editRecordSchema.safeParse(Object.fromEntries(formData));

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
      const result = await editDisciplineRecordAction(schoolId, formData).catch(() => ({
        ok: false as const,
        error: "The change could not be saved. Try again.",
        fieldErrors: undefined,
      }));

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        showRefusal(formRef.current, result.error);
        return;
      }

      const saved = result.recordChanged
        ? `Saved — now on ${result.current} / 40.`
        : "The record is unchanged.";

      if (!result.notice) {
        toast.success(saved);
      } else if (result.notice.ok) {
        toast.success(
          `${saved} Parent 1 was sent the ${result.recordChanged ? "correction" : "new text"}.`,
        );
      } else {
        // The edit stands; only the text did not go.
        toast.warning(`${saved} Parent 1 was not texted: ${result.notice.error}`, {
          duration: 10_000,
        });
      }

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
          <FieldLabel htmlFor="violationId">Violation</FieldLabel>
          <NativeSelect
            id="violationId"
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
          ) : null}
        </Field>

        <Field data-invalid={Boolean(errors.pointsDeducted)}>
          <FieldLabel htmlFor="pointsDeducted">Points to deduct</FieldLabel>
          <Input
            id="pointsDeducted"
            name="pointsDeducted"
            type="number"
            inputMode="numeric"
            min={0}
            max={chosen?.defaultDeduction}
            step={1}
            value={points}
            onChange={(event) => setPoints(event.target.value)}
            aria-invalid={Boolean(errors.pointsDeducted)}
            className="w-28"
          />
          <FieldError errors={errors.pointsDeducted?.map((message) => ({ message }))} />
          {chosen ? (
            <FieldDescription>
              {`Normally ${chosen.defaultDeduction} ${
                chosen.defaultDeduction === 1 ? "point" : "points"
              }. You can lower it, down to 0, but not raise it.`}
            </FieldDescription>
          ) : null}
        </Field>

        <Field data-invalid={Boolean(errors.occurredAt)}>
          <FieldLabel htmlFor="occurredAt">Date</FieldLabel>
          <DateInput
            id="occurredAt"
            name="occurredAt"
            min={minDate}
            max={maxDate}
            defaultValue={record.occurredAt}
            aria-invalid={Boolean(errors.occurredAt)}
          />
          <FieldError errors={errors.occurredAt?.map((message) => ({ message }))} />
          <FieldDescription>Within the current term, and not after today.</FieldDescription>
        </Field>

        <Field>
          <FieldLabel htmlFor="notes">
            Notes <span className="text-muted-foreground">(optional)</span>
          </FieldLabel>
          <Input id="notes" name="notes" defaultValue={record.notes ?? ""} />
        </Field>

        {canTextCorrection ? (
          <div className="border-t border-border pt-4">
            <label htmlFor={notifyId} className="flex items-center gap-2 text-sm font-medium">
              <Checkbox
                id={notifyId}
                checked={notify}
                onCheckedChange={(checked) => {
                  setNotify(checked === true);
                  setSmsBody(null);
                }}
              />
              Text Parent 1 the corrected details
            </label>
            <FieldDescription className="mt-1">
              {notify
                ? "One or two SMS from the school's balance (a correction is longer), marked as a correction, with the violation, points and points left as they will be after this edit."
                : "Parent 1 was texted about this violation. Leave unticked to save without texting them again."}
            </FieldDescription>
            {notify && canEditSms ? (
              <SmsEditor load={loadPreview} onEditedChange={setSmsBody} error={errors.smsBody?.[0]} />
            ) : null}
          </div>
        ) : null}
      </FieldGroup>

      <DialogFooter className="mt-6">
        <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
          Cancel
        </DialogClose>
        <Button type="submit" pending={pending} pendingLabel="Saving…">
          <Pencil />
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
