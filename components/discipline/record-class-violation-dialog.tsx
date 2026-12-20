"use client";

import { Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { toast } from "@/lib/toast";
import type { Wording } from "@/lib/wording";

import {
  recordClassViolationAction,
  type ClassSmsPlan,
} from "@/app/schools/[schoolId]/(workspace)/discipline/actions";
import {
  groupViolations,
  showRefusal,
  type ViolationOption,
} from "@/components/discipline/record-violation-dialog";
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
import { DISCIPLINE_STARTING_POINTS, OTHER_REASON_OPTION } from "@/lib/discipline";
import { kigaliIsoDate, VIOLATION_CATEGORY_LABELS } from "@/lib/format";
import { classViolationSchema } from "@/lib/schemas/discipline";

export type ClassStudentOption = {
  id: string;
  name: string;
  studentNumber: string;
};

/**
 * Records one violation for a whole class (2026-11-12), for administrators
 * and System Monitors.
 *
 * The same fields and rules as recording for one student, with the class list
 * below them: everyone starts ticked, and unticking leaves a student out. The
 * server reads the class's roster again and decides; this list only says who
 * is meant.
 *
 * Texting Parent 1 of each student is a choice, off unless ticked, and is
 * never sent unseen: the first press saves nothing and comes back with how
 * many SMS it would be (`ClassSmsPlan`), shown above the button, which then
 * reads "Record and send N SMS". Changing who is ticked asks again.
 *
 * Instead of a violation, "Another reason" takes points for a reason written
 * in the form, such as "Deliberation": the reason becomes required and the
 * points run from 1 to 40. It needs no violation to be configured.
 *
 * When the class already has the violation on that date, the server saves
 * nothing and says so; pressing again sends its key back, which confirms that
 * violation and date only.
 */
export function RecordClassViolationDialog({
  schoolId,
  classId,
  className,
  students,
  violations,
  termName,
  canTextGuardians,
  wording,
}: {
  schoolId: string;
  classId: string;
  className: string;
  students: ClassStudentOption[];
  violations: ViolationOption[];
  termName: string;
  /** False when Messaging is switched off for the school: no option at all. */
  canTextGuardians: boolean;
  wording: Wording;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>("");
  const [points, setPoints] = useState<string>("");
  /** The students left out; empty means the whole class. */
  const [leftOut, setLeftOut] = useState<Set<string>>(new Set());
  /** The key of an "already recorded" warning the server gave, if any. */
  const [duplicateKey, setDuplicateKey] = useState<string | null>(null);
  const [notify, setNotify] = useState(false);
  /** The count the server gave for texting, waiting to be agreed to. */
  const [smsPlan, setSmsPlan] = useState<ClassSmsPlan | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const listId = useId();
  const notifyId = useId();
  const willNotify = canTextGuardians && notify;

  // Kigali's today, not UTC's: from midnight to 02:00 they differ (DI-33).
  const today = kigaliIsoDate();
  const chosen = violations.find((violation) => violation.id === selected);
  /** A written reason instead of one of the school's violations. */
  const other = selected === OTHER_REASON_OPTION;
  const ticked = students.filter((student) => !leftOut.has(student.id));
  const countLabel = `${ticked.length} ${ticked.length === 1 ? "student" : "students"}`;

  function reset() {
    setErrors({});
    setFormError(null);
  }

  function close() {
    setOpen(false);
    reset();
    setLeftOut(new Set());
    setDuplicateKey(null);
    setNotify(false);
    setSmsPlan(null);
  }

  /** Who is ticked decides how many SMS: a count agreed to is asked again. */
  function changeLeftOut(next: Set<string>) {
    setLeftOut(next);
    setSmsPlan(null);
  }

  function toggle(studentId: string, checked: boolean) {
    const next = new Set(leftOut);

    if (checked) next.delete(studentId);
    else next.add(studentId);

    changeLeftOut(next);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    reset();

    const formData = new FormData(event.currentTarget);

    for (const student of ticked) {
      formData.append("studentIds", student.id);
    }

    if (duplicateKey) formData.set("confirmDuplicate", duplicateKey);
    formData.set("notifyGuardians", willNotify ? "true" : "false");
    if (willNotify && smsPlan) formData.set("confirmSms", String(smsPlan.messages));

    const parsed = classViolationSchema.safeParse({
      ...Object.fromEntries(formData),
      studentIds: formData.getAll("studentIds"),
    });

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
      const result = await recordClassViolationAction(schoolId, classId, formData).catch(
        () => ({
          ok: false as const,
          error: "The violation could not be recorded. Try again.",
          fieldErrors: undefined,
          duplicateKey: undefined,
          sms: undefined,
        }),
      );

      // Not a refusal: the number of SMS, to be agreed to before anything
      // is saved or sent.
      if (!result.ok && result.sms) {
        setSmsPlan(result.sms);
        return;
      }

      if (!result.ok) {
        setSmsPlan(null);
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        setDuplicateKey(result.duplicateKey ?? null);
        showRefusal(formRef.current, result.error);
        return;
      }

      const recorded = `Recorded for ${result.students} ${
        result.students === 1 ? "student" : "students"
      } in ${className}. ${result.applied} ${
        result.applied === 1 ? "point" : "points"
      } deducted from each.`;
      const { notices } = result;

      if (!notices) {
        toast.success(recorded);
      } else if (notices.notSent === 0) {
        toast.success(`${recorded} ${notices.sent} SMS sent to parents.`);
      } else {
        // The records stand; only some texts did not go.
        toast.warning(
          `${recorded} ${notices.sent} SMS sent to parents, ${notices.notSent} not sent: ${
            notices.firstError ?? "the text could not be sent."
          }`,
          { duration: 12_000 },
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
        if (next) setOpen(true);
        // A request in flight finishes before the dialog can close.
        else if (!pending) close();
      }}
    >
      <DialogTrigger
        render={
          <Button>
            <Users /> Record for {wording.class}
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record for the {wording.class}</DialogTitle>
          <DialogDescription>
            Against every student ticked in {className} · {termName}.
          </DialogDescription>
        </DialogHeader>

        <form ref={formRef} onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <div
                role="alert"
                className={
                  duplicateKey
                    ? "rounded-lg border border-warning/25 bg-warning-soft px-3 py-2 text-sm text-warning-strong"
                    : "rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger-strong"
                }
              >
                {formError}
              </div>
            ) : null}

            <Field data-invalid={Boolean(errors.violationId)}>
              <FieldLabel htmlFor="classViolationId">Violation or reason</FieldLabel>
              <NativeSelect
                id="classViolationId"
                name="violationId"
                value={selected}
                onChange={(event) => {
                  const id = event.target.value;
                  setSelected(id);
                  // A new violation starts again from its own deduction.
                  const next = violations.find((violation) => violation.id === id);
                  setPoints(next ? String(next.defaultDeduction) : "");
                }}
                aria-invalid={Boolean(errors.violationId)}
              >
                <option value="" disabled>
                  Choose a violation or another reason
                </option>
                <option value={OTHER_REASON_OPTION}>
                  Another reason (write it below)
                </option>
                {/* By category, as in the one-student dialog (DI-24). */}
                {groupViolations(violations).map((group) => (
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
              {chosen ? (
                <FieldDescription>
                  {VIOLATION_CATEGORY_LABELS[chosen.category]}
                  {chosen.decisionType
                    ? `. Comes with a decision: ${chosen.decisionType.name}, proposed for each student for an administrator to confirm.`
                    : null}
                </FieldDescription>
              ) : other ? (
                <FieldDescription>
                  Points taken from the {wording.class} without one of the school&apos;s
                  violations. Write why below.
                </FieldDescription>
              ) : null}
            </Field>

            <Field data-invalid={Boolean(errors.pointsDeducted)}>
              <FieldLabel htmlFor="classPointsDeducted">
                Points to deduct from each student
              </FieldLabel>
              <Input
                id="classPointsDeducted"
                name="pointsDeducted"
                type="number"
                inputMode="numeric"
                min={other ? 1 : 0}
                max={other ? DISCIPLINE_STARTING_POINTS : chosen?.defaultDeduction}
                step={1}
                value={points}
                onChange={(event) => setPoints(event.target.value)}
                disabled={!chosen && !other}
                aria-invalid={Boolean(errors.pointsDeducted)}
                className="w-28"
              />
              <FieldError
                errors={errors.pointsDeducted?.map((message) => ({ message }))}
              />
              <FieldDescription>
                {chosen
                  ? `Normally ${chosen.defaultDeduction} ${
                      chosen.defaultDeduction === 1 ? "point" : "points"
                    }. You can lower it, down to 0, but not raise it.`
                  : other
                    ? `From 1 to ${DISCIPLINE_STARTING_POINTS} points.`
                    : "Choose a violation or another reason first."}
              </FieldDescription>
            </Field>

            <Field data-invalid={Boolean(errors.occurredAt)}>
              <FieldLabel htmlFor="classOccurredAt">Date</FieldLabel>
              <DateInput
                id="classOccurredAt"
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

            <Field data-invalid={Boolean(errors.notes)}>
              <FieldLabel htmlFor="classNotes">
                {other ? (
                  "Reason"
                ) : (
                  <>
                    Notes{" "}
                    <span className="text-muted-foreground">(optional)</span>
                  </>
                )}
              </FieldLabel>
              <Input
                id="classNotes"
                name="notes"
                maxLength={500}
                placeholder={other ? "For example, Deliberation" : undefined}
                aria-invalid={Boolean(errors.notes)}
              />
              <FieldError errors={errors.notes?.map((message) => ({ message }))} />
              <FieldDescription>
                {other
                  ? "Why the points are taken. Written on every student's record and discipline report."
                  : "Written on every student's record."}
              </FieldDescription>
            </Field>

            <div
              role="group"
              aria-labelledby={listId}
              className="border-t border-border pt-4"
            >
              {/* Stays in view while the list scrolls with the dialog (DI-31).
                  The dialog has 1rem of padding, where Chrome pins a sticky box. */}
              <div className="sticky -top-4 z-10 -mx-4 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-popover px-4 py-2">
                <p id={listId} className="text-sm font-medium" aria-live="polite">
                  {ticked.length} of {students.length} selected
                </p>
                <span className="flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={leftOut.size === 0}
                    onClick={() => changeLeftOut(new Set())}
                  >
                    Tick all
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={ticked.length === 0}
                    onClick={() =>
                      changeLeftOut(new Set(students.map((student) => student.id)))
                    }
                  >
                    Untick all
                  </Button>
                </span>
              </div>
              <FieldDescription className="mt-1">
                Untick anyone this does not apply to, such as a student who was
                absent.
              </FieldDescription>
              {/* No scroller of its own: the dialog scrolls (DI-31). */}
              <ul className="mt-3 divide-y divide-border rounded-lg ring-1 ring-border">
                {students.map((student) => {
                  const id = `${listId}-${student.id}`;

                  return (
                    <li key={student.id}>
                      <label
                        htmlFor={id}
                        className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm"
                      >
                        <Checkbox
                          id={id}
                          checked={!leftOut.has(student.id)}
                          onCheckedChange={(checked) =>
                            toggle(student.id, checked === true)
                          }
                        />
                        <span className="min-w-0 flex-1 break-words">{student.name}</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {student.studentNumber}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <FieldError
                className="mt-2"
                errors={errors.studentIds?.map((message) => ({ message }))}
              />
            </div>

            {canTextGuardians ? (
              <div className="border-t border-border pt-4">
                <label htmlFor={notifyId} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
                  <Checkbox
                    id={notifyId}
                    checked={notify}
                    onCheckedChange={(checked) => {
                      setNotify(checked === true);
                      setSmsPlan(null);
                    }}
                  />
                  Text Parent 1 of each student
                </label>
                <FieldDescription className="mt-1">
                  {notify
                    ? "One SMS from the school's balance for each student ticked whose Parent 1 has a mobile number, telling them the violation, the points deducted and the points left this term. You will be shown how many before anything is sent."
                    : "Leave unticked to record without texting anyone."}
                </FieldDescription>
              </div>
            ) : null}

            {willNotify && smsPlan ? (
              <div
                role="alert"
                className="rounded-lg border border-warning/25 bg-warning-soft px-3 py-2 text-sm text-warning-strong"
              >
                <p className="font-medium">This will send {smsPlan.messages} SMS.</p>
                <p className="mt-1">
                  One to Parent 1 of each student ticked who has a mobile number.
                  {smsPlan.withoutNumber > 0
                    ? ` ${smsPlan.withoutNumber} ${
                        smsPlan.withoutNumber === 1 ? "student has" : "students have"
                      } no Parent 1 mobile number and will not be texted.`
                    : ""}{" "}
                  The school has {smsPlan.balance} SMS, so{" "}
                  {smsPlan.balance - smsPlan.messages} will be left. Nothing has been
                  recorded or sent yet: press Record and send to confirm.
                </p>
              </div>
            ) : null}
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
              Cancel
            </DialogClose>
            <Button
              type="submit"
              disabled={ticked.length === 0}
              pending={pending}
              pendingLabel="Recording…"
            >
              <Users />
              {willNotify && smsPlan
                ? `Record and send ${smsPlan.messages} SMS`
                : duplicateKey
                  ? "Record anyway"
                  : `Record for ${countLabel}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
