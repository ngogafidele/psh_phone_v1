"use client";

import { Gavel, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { recordDecisionAction } from "@/app/schools/[schoolId]/(workspace)/discipline/decision-actions";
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
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { previewDecisionNoticeAction } from "@/lib/actions/notice-texts";
import { formatNumber } from "@/lib/format";
import { recordDecisionSchema } from "@/lib/schemas/discipline";
import { toast } from "@/lib/toast";
import type { Wording } from "@/lib/wording";

export type DecisionOption = {
  id: string;
  name: string;
  description: string | null;
  expelsStudent: boolean;
  needsDates: boolean;
};

/**
 * Takes a decision for a student below the red line (2026-11-28).
 * Administrators and System Monitors; the server reads the points, the line
 * and the term for itself, and refuses a student on or over the line.
 */
export function RecordDecisionDialog({
  schoolId,
  studentId,
  studentName,
  termName,
  points,
  redLine,
  decisions,
  canText,
  hasParent1Phone,
  smsBalance,
  triggerVariant = "default",
  forRecord = null,
  wording,
}: {
  schoolId: string;
  studentId: string;
  studentName: string;
  termName: string;
  points: number;
  /** Null for a decision taken for a violation while the school has no line. */
  redLine: number | null;
  decisions: DecisionOption[];
  /** Messaging is on for the school (stage 3); off hides texting. */
  canText: boolean;
  hasParent1Phone: boolean;
  smsBalance: number | null;
  triggerVariant?: "default" | "outline";
  /**
   * A decision for one violation that came with a decision (2026-11-28):
   * the record it answers, how to name it, and the decision it proposed,
   * chosen to start with. Without it, the decision is one below the red line.
   */
  forRecord?: { id: string; label: string; decisionTypeId: string } | null;
  wording: Wording;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  // A proposed decision starts chosen, if the school still offers it.
  const proposed =
    forRecord && decisions.some((decision) => decision.id === forRecord.decisionTypeId)
      ? forRecord.decisionTypeId
      : "";
  const [chosenId, setChosenId] = useState(proposed);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notify, setNotify] = useState(false);
  /** The administrator's own wording, or null for the standard text. */
  const [smsBody, setSmsBody] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const chosen = decisions.find((decision) => decision.id === chosenId) ?? null;
  const willNotify = canText && hasParent1Phone && notify;

  /** The standard text, from the form as it is now. */
  function loadPreview() {
    const formData = new FormData(formRef.current ?? undefined);
    formData.set("studentId", studentId);
    if (forRecord) formData.set("recordId", forRecord.id);

    return previewDecisionNoticeAction(schoolId, formData);
  }

  function onOpenChange(next: boolean) {
    if (next) {
      setChosenId(proposed);
      setErrors({});
      setFormError(null);
      setNotify(false);
      setSmsBody(null);
    }

    setOpen(next);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    formData.set("studentId", studentId);
    if (forRecord) formData.set("recordId", forRecord.id);
    formData.set("notifyGuardian", willNotify ? "true" : "false");
    if (willNotify && smsBody !== null) formData.set("smsBody", smsBody);
    const parsed = recordDecisionSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    if (chosen?.needsDates && (!parsed.data.startsOn || !parsed.data.endsOn)) {
      setErrors({
        ...(parsed.data.startsOn ? {} : { startsOn: ["Enter the start date."] }),
        ...(parsed.data.endsOn ? {} : { endsOn: ["Enter the end date."] }),
      });
      return;
    }

    startTransition(async () => {
      const result = await recordDecisionAction(schoolId, formData);

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(
        result.expelled ? `${studentName} is expelled.` : `Decision recorded for ${studentName}.`,
      );

      // The decision stands either way; a text that failed says why.
      if (result.notice?.ok) {
        toast.success(`Parent 1 was texted at ${result.notice.to}.`);
      } else if (result.notice) {
        toast.error(`Parent 1 was not texted: ${result.notice.error}`, { duration: 10_000 });
      }
      setOpen(false);
      router.refresh();
    });
  }

  const errorList = (field: string) => errors[field]?.map((message) => ({ message }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant={triggerVariant} />}>
        <Gavel /> Take a decision
      </DialogTrigger>

      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{studentName}</DialogTitle>
          <DialogDescription>
            {forRecord
              ? `Take a decision for ${forRecord.label} · ${points} ${points === 1 ? "point" : "points"} in ${termName}.`
              : `Take a decision · ${points} ${points === 1 ? "point" : "points"} in ${termName}, under the red line of ${redLine}.`}
          </DialogDescription>
        </DialogHeader>

        {decisions.length === 0 ? (
          <div className="space-y-4">
            <Callout tone="info">
              No decisions are set up yet. Add the school&apos;s decisions on the Violations
              page first.
            </Callout>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>Close</DialogClose>
              <Button
                nativeButton={false}
                render={<Link href={`/schools/${schoolId}/discipline/violations`} />}
              >
                Set up decisions
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form ref={formRef} onSubmit={onSubmit} noValidate>
            <FieldGroup>
              {formError ? (
                <Callout tone="danger" role="alert">
                  {formError}
                </Callout>
              ) : null}

              <Field data-invalid={Boolean(errors.decisionTypeId)}>
                <FieldLabel htmlFor="decisionTypeId">Decision</FieldLabel>
                <NativeSelect
                  id="decisionTypeId"
                  name="decisionTypeId"
                  value={chosenId}
                  onChange={(event) => setChosenId(event.target.value)}
                  aria-invalid={Boolean(errors.decisionTypeId)}
                >
                  <option value="">Choose a decision</option>
                  {decisions.map((decision) => (
                    <option key={decision.id} value={decision.id}>
                      {decision.name}
                      {decision.expelsStudent ? " · expels" : ""}
                    </option>
                  ))}
                </NativeSelect>
                {chosen?.description ? (
                  <FieldDescription>{chosen.description}</FieldDescription>
                ) : null}
                <FieldError errors={errorList("decisionTypeId")} />
              </Field>

              {chosen?.needsDates ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field data-invalid={Boolean(errors.startsOn)}>
                    <FieldLabel htmlFor="startsOn">From</FieldLabel>
                    <DateInput
                      id="startsOn"
                      name="startsOn"
                      required
                      aria-invalid={Boolean(errors.startsOn)}
                    />
                    <FieldError errors={errorList("startsOn")} />
                  </Field>
                  <Field data-invalid={Boolean(errors.endsOn)}>
                    <FieldLabel htmlFor="endsOn">To</FieldLabel>
                    <DateInput
                      id="endsOn"
                      name="endsOn"
                      required
                      aria-invalid={Boolean(errors.endsOn)}
                    />
                    <FieldError errors={errorList("endsOn")} />
                  </Field>
                </div>
              ) : null}

              <Field data-invalid={Boolean(errors.notes)}>
                <FieldLabel htmlFor="decision-notes">
                  Notes <span className="text-muted-foreground">(optional)</span>
                </FieldLabel>
                <Textarea
                  id="decision-notes"
                  name="notes"
                  rows={3}
                  maxLength={500}
                  aria-invalid={Boolean(errors.notes)}
                />
                <FieldError errors={errorList("notes")} />
              </Field>

              {canText ? (
                <div className="border-t border-border pt-4">
                  {/* The whole row is the target, 44 px (DI-28). */}
                  <label
                    htmlFor="decision-notify"
                    className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium has-disabled:cursor-not-allowed has-disabled:text-muted-foreground"
                  >
                    <Checkbox
                      id="decision-notify"
                      checked={willNotify}
                      disabled={!hasParent1Phone}
                      onCheckedChange={(checked) => {
                        setNotify(checked === true);
                        setSmsBody(null);
                      }}
                    />
                    Text Parent 1
                  </label>
                  <FieldDescription>
                    {!hasParent1Phone
                      ? "No Parent 1 phone number is on file for this student."
                      : willNotify
                        ? `Tells them the decision${
                            chosen?.needsDates ? " and its dates" : ""
                          } and the points left this term. One SMS from the school's balance${
                            smsBalance !== null ? `: ${formatNumber(smsBalance)} left` : ""
                          }.`
                        : "Leave unticked to record the decision without texting anyone."}
                  </FieldDescription>
                  {willNotify && chosen ? (
                    <SmsEditor
                      // A new choice is a new standard text.
                      key={chosen.id}
                      load={loadPreview}
                      onEditedChange={setSmsBody}
                      error={errors.smsBody?.[0]}
                    />
                  ) : null}
                </div>
              ) : null}

              {chosen?.expelsStudent ? (
                <Callout tone="danger" title={`This expels ${studentName}`}>
                  <p>
                    Their status becomes Expelled and they are taken out of their {wording.class}. They
                    cannot be enrolled or given violations; their history stays. Deleting this
                    decision later gives back their status, but not their {wording.class}.
                  </p>
                </Callout>
              ) : null}
            </FieldGroup>

            <DialogFooter className="mt-6">
              <DialogClose render={<Button type="button" variant="outline" />}>
                Cancel
              </DialogClose>
              <Button
                type="submit"
                variant={chosen?.expelsStudent ? "destructive-solid" : "default"}
                disabled={pending}
              >
                {pending ? <Loader2 className="animate-spin" /> : <Gavel />}
                {chosen?.expelsStudent ? `Expel ${studentName}` : "Record decision"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
