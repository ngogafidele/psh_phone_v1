"use client";

import { Minus, Plus, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { recordViolationAction } from "@/app/schools/[schoolId]/(workspace)/discipline/actions";
import { SmsEditor } from "@/components/messaging/sms-editor";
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
import { DateInput } from "@/components/shared/date-input";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { previewViolationNoticeAction } from "@/lib/actions/notice-texts";
import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";
import { formatNumber, kigaliIsoDate, VIOLATION_CATEGORY_LABELS } from "@/lib/format";
import { ViolationCategory } from "@/lib/generated/prisma/enums";
import { recordViolationSchema } from "@/lib/schemas/discipline";

/**
 * A refused save, where it can be seen: the dialog scrolls (2026-11-11), so
 * the message at its top can be out of view while Save is pressed at the
 * bottom. Scrolls back to it and repeats it as a toast.
 */
export function showRefusal(form: HTMLFormElement | null, error: string) {
  form?.closest('[data-slot="dialog-content"]')?.scrollTo({ top: 0, behavior: "smooth" });
  toast.error(error);
}

export type ViolationOption = {
  id: string;
  name: string;
  defaultDeduction: number;
  category: ViolationCategory;
  /** The decision it comes with (2026-11-28), proposed when it is recorded. */
  decisionType?: { name: string } | null;
};

/**
 * The violations as `<optgroup>`s by category, in the categories' own order
 * and alphabetical within each (DI-24). Keeps the phone's native picker.
 */
export function groupViolations<T extends ViolationOption>(violations: readonly T[]) {
  return Object.values(ViolationCategory)
    .map((category) => ({
      category,
      label: VIOLATION_CATEGORY_LABELS[category],
      items: violations
        .filter((violation) => violation.category === category)
        .sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .filter((group) => group.items.length > 0);
}

const DISCARD_MESSAGE = "Close without recording? What you entered will be lost.";

/**
 * Records a violation against one student.
 *
 * Choosing a violation fills Points with its *configured* deduction, which the
 * recorder may lower, down to 0. The server caps it at the configured
 * deduction read from the violation row, so tampering with this form can
 * lower what a student loses but never raise it.
 *
 * Texting the guardian is chosen here, by whoever records it, and is off
 * unless they tick it. The server composes the message and checks the number
 * again; `hasParent1Phone` only keeps the option honest. An administrator
 * may see the text and change it first (`SmsEditor`, 2026-10-30).
 *
 * The title names the student and their class, so a wrong row on a roster is
 * obvious before anything is saved (DI-23).
 */
export function RecordViolationDialog({
  schoolId,
  studentId,
  studentName,
  className,
  violations,
  termName,
  hasParent1Phone,
  canTextGuardian,
  canEditSms,
  canManageViolations = false,
  smsBalance = null,
  trigger = "button",
}: {
  schoolId: string;
  studentId: string;
  studentName: string;
  /** The student's class, shown under their name. */
  className?: string | null;
  violations: ViolationOption[];
  termName: string | null;
  /**
   * Whether Parent 1 has a phone on file. `null` when the page does not know
   * (a class roster): the option is offered, and the server, which checks the
   * number anyway, says if no text went.
   */
  hasParent1Phone: boolean | null;
  /** False when Messaging is switched off for the school: no option at all. */
  canTextGuardian: boolean;
  /** Administrators and System Monitors see and may edit the text. */
  canEditSms: boolean;
  /** Administrators and monitors are pointed to set violations up. */
  canManageViolations?: boolean;
  /** The school's SMS balance, shown beside "Text Parent 1". */
  smsBalance?: number | null;
  /** "button": the page's main action. "row": a compact Record on a roster row. */
  trigger?: "button" | "row";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>("");
  const [points, setPoints] = useState<string>("");
  const [notify, setNotify] = useState(false);
  const [dirty, setDirty] = useState(false);
  /** The administrator's own wording, or null for the standard text. */
  const [smsBody, setSmsBody] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const ids = useId();
  const phoneKnownMissing = hasParent1Phone === false;
  const willNotify = canTextGuardian && notify && !phoneKnownMissing;

  // Kigali's today, not UTC's: from midnight to 02:00 they differ (DI-33).
  const today = kigaliIsoDate();
  const chosen = violations.find((violation) => violation.id === selected);
  const groups = groupViolations(violations);
  const pointsValue = Number(points);
  const max = chosen?.defaultDeduction ?? 0;

  function reset() {
    setErrors({});
    setFormError(null);
  }

  function close() {
    setOpen(false);
    reset();
    setNotify(false);
    setSmsBody(null);
    setSelected("");
    setPoints("");
    setDirty(false);
  }

  function step(by: number) {
    if (!chosen) return;
    const current = Number.isFinite(pointsValue) ? pointsValue : chosen.defaultDeduction;
    setPoints(String(Math.min(max, Math.max(0, Math.round(current) + by))));
    setDirty(true);
  }

  /** The standard text, from the form as it is now. */
  function loadPreview() {
    const formData = new FormData(formRef.current ?? undefined);
    formData.set("studentId", studentId);

    return previewViolationNoticeAction(schoolId, formData);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    reset();

    const formData = new FormData(event.currentTarget);
    formData.set("studentId", studentId);
    formData.set("notifyGuardian", willNotify ? "true" : "false");
    if (willNotify && smsBody !== null) formData.set("smsBody", smsBody);

    const parsed = recordViolationSchema.safeParse(
      Object.fromEntries(formData),
    );

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    // The server enforces this too; checking here just answers sooner.
    if (chosen && parsed.data.pointsDeducted > chosen.defaultDeduction) {
      setErrors({
        pointsDeducted: [`Enter ${chosen.defaultDeduction} or fewer.`],
      });
      return;
    }

    startTransition(async () => {
      const result = await recordViolationAction(schoolId, formData).catch(() => ({
        ok: false as const,
        error: "The violation could not be recorded. Try again.",
        fieldErrors: undefined,
      }));

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        showRefusal(formRef.current, result.error);
        return;
      }

      // The server recalculates and returns the new score (§10.5 step 9).
      // Named, so a record against the wrong row is noticed at once (DI-27).
      const recorded = `Recorded for ${studentName}. ${result.current} / ${DISCIPLINE_STARTING_POINTS} this term.`;

      if (!result.notice) {
        toast.success(recorded);
      } else if (result.notice.ok) {
        toast.success(`${recorded} Parent 1 was texted.`);
      } else {
        // The record stands; only the text did not go.
        toast.warning(
          `${recorded} Parent 1 was not texted: ${result.notice.error}`,
          { duration: 10_000 },
        );
      }

      close();
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setOpen(true);
          return;
        }
        // Never mid-save, and not over what was entered without asking (DI-30).
        if (pending) return;
        if (dirty && !window.confirm(DISCARD_MESSAGE)) return;
        close();
      }}
    >
      <DialogTrigger
        render={
          trigger === "row" ? (
            <Button
              variant="outline"
              size="sm"
              aria-label={`Record a violation for ${studentName}`}
            />
          ) : (
            <Button />
          )
        }
      >
        <ShieldAlert />
        {trigger === "row" ? "Record" : "Record violation"}
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-lg">{studentName}</DialogTitle>
          <DialogDescription>
            Record a violation
            {className ? ` · ${className}` : ""}
            {termName ? ` · ${termName}` : ""}
          </DialogDescription>
        </DialogHeader>

        {violations.length === 0 ? (
          <div className="space-y-4 py-4 text-center">
            <p className="text-sm text-muted-foreground">
              {canManageViolations
                ? "Set up your school's violations first."
                : "No violations have been set up yet. Ask an administrator."}
            </p>
            {canManageViolations ? (
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={`/schools/${schoolId}/discipline/violations`} />}
              >
                <Plus /> Add violation
              </Button>
            ) : null}
          </div>
        ) : (
          <form ref={formRef} onSubmit={onSubmit} onInput={() => setDirty(true)} noValidate>
            <FieldGroup>
              {formError ? (
                <Callout tone="danger" role="alert">
                  {formError}
                </Callout>
              ) : null}

              <Field data-invalid={Boolean(errors.violationId)}>
                <FieldLabel htmlFor={`${ids}-violation`}>Violation</FieldLabel>
                <NativeSelect
                  id={`${ids}-violation`}
                  name="violationId"
                  value={selected}
                  onChange={(event) => {
                    const id = event.target.value;
                    setSelected(id);
                    setDirty(true);
                    // A new violation starts again from its own deduction.
                    const next = violations.find((violation) => violation.id === id);
                    setPoints(next ? String(next.defaultDeduction) : "");
                  }}
                  aria-invalid={Boolean(errors.violationId)}
                >
                  <option value="" disabled>
                    Choose a violation
                  </option>
                  {groups.map((group) => (
                    <optgroup key={group.category} label={group.label}>
                      {group.items.map((violation) => (
                        <option key={violation.id} value={violation.id}>
                          {violation.name} · −{violation.defaultDeduction}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </NativeSelect>
                <FieldError
                  errors={errors.violationId?.map((message) => ({ message }))}
                />
              </Field>

              <Field data-invalid={Boolean(errors.pointsDeducted)}>
                <FieldLabel htmlFor={`${ids}-points`}>
                  Points to deduct
                  {chosen ? (
                    <span className="font-normal text-muted-foreground"> (up to {max})</span>
                  ) : null}
                </FieldLabel>
                {/* − / + for a thumb, the box for typing (DI-25). */}
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => step(-1)}
                    disabled={!chosen || pointsValue <= 0}
                    aria-label="One point fewer"
                  >
                    <Minus />
                  </Button>
                  <Input
                    id={`${ids}-points`}
                    name="pointsDeducted"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={chosen?.defaultDeduction}
                    step={1}
                    value={points}
                    onChange={(event) => setPoints(event.target.value)}
                    disabled={!chosen}
                    aria-invalid={Boolean(errors.pointsDeducted)}
                    aria-describedby={`${ids}-points-help`}
                    className="w-20 text-center tabular-nums"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => step(1)}
                    disabled={!chosen || pointsValue >= max}
                    aria-label="One point more"
                  >
                    <Plus />
                  </Button>
                </div>
                <FieldError
                  errors={errors.pointsDeducted?.map((message) => ({ message }))}
                />
                <FieldDescription id={`${ids}-points-help`}>
                  {chosen
                    ? `${VIOLATION_CATEGORY_LABELS[chosen.category]}. Normally ${chosen.defaultDeduction} ${
                        chosen.defaultDeduction === 1 ? "point" : "points"
                      }; you can lower it, down to 0, but not raise it.`
                    : "Choose a violation first."}
                </FieldDescription>
              </Field>

              {/* A violation that comes with a decision says so before it is
                  recorded: an administrator will be asked to confirm it. */}
              {chosen?.decisionType ? (
                <Callout tone="warning" title={`Comes with a decision: ${chosen.decisionType.name}`}>
                  <p>
                    Recording it also proposes this decision. A school administrator confirms
                    it, or chooses another.
                  </p>
                </Callout>
              ) : null}

              <Field data-invalid={Boolean(errors.occurredAt)}>
                <FieldLabel htmlFor={`${ids}-date`}>Date</FieldLabel>
                <DateInput
                  id={`${ids}-date`}
                  name="occurredAt"
                  max={today}
                  defaultValue={today}
                  aria-invalid={Boolean(errors.occurredAt)}
                />
                <FieldError
                  errors={errors.occurredAt?.map((message) => ({ message }))}
                />
                <FieldDescription>
                  The term is taken from the school calendar for this date.
                </FieldDescription>
              </Field>

              <Field>
                <FieldLabel htmlFor={`${ids}-notes`}>
                  Notes{" "}
                  <span className="text-muted-foreground">(optional)</span>
                </FieldLabel>
                <Input id={`${ids}-notes`} name="notes" />
              </Field>

              {canTextGuardian ? (
                <div className="border-t border-border pt-4">
                  {/* The whole row is the target, 44 px (DI-28). */}
                  <label
                    htmlFor={`${ids}-notify`}
                    className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium has-disabled:cursor-not-allowed has-disabled:text-muted-foreground"
                  >
                    <Checkbox
                      id={`${ids}-notify`}
                      checked={willNotify}
                      disabled={phoneKnownMissing}
                      onCheckedChange={(checked) => {
                        setNotify(checked === true);
                        setSmsBody(null);
                        setDirty(true);
                      }}
                    />
                    Text Parent 1
                  </label>
                  <FieldDescription>
                    {phoneKnownMissing
                      ? "No Parent 1 phone number is on file for this student."
                      : willNotify
                        ? `Tells them the violation, the points deducted and the points left this term${
                            hasParent1Phone === null ? ", if a Rwandan mobile is on file for Parent 1" : ""
                          }. Paid from the school's SMS balance${
                            smsBalance !== null ? `: ${formatNumber(smsBalance)} left` : ""
                          }.`
                        : "Leave unticked to record the violation without texting anyone."}
                  </FieldDescription>
                  {willNotify && canEditSms ? (
                    <SmsEditor
                      load={loadPreview}
                      onEditedChange={setSmsBody}
                      error={errors.smsBody?.[0]}
                    />
                  ) : null}
                </div>
              ) : null}
            </FieldGroup>

            <DialogFooter className="mt-6">
              <DialogClose
                render={<Button type="button" variant="outline" disabled={pending} />}
              >
                Cancel
              </DialogClose>
              <Button type="submit" pending={pending} pendingLabel="Recording…">
                <ShieldAlert />
                Record violation
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
