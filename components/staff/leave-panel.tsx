"use client";

import { Check, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  createLeaveRequestAction,
  decideLeaveRequestAction,
} from "@/app/schools/[schoolId]/(workspace)/staff/actions";
import { StatusBadge } from "@/components/shared/status-badge";
import { Callout } from "@/components/shared/callout";
import { LEAVE_STATUS_TONE } from "@/lib/status-tones";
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
import { DateInput } from "@/components/shared/date-input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { typedDateToIso } from "@/lib/date-input";
import {
  formatDate,
  kigaliIsoDate,
  LEAVE_STATUS_LABELS,
  LEAVE_TYPE_LABELS,
} from "@/lib/format";
import { LeaveStatus, LeaveType } from "@/lib/generated/prisma/enums";
import { createLeaveRequestSchema } from "@/lib/schemas/staff";
import { workingDaysBetween } from "@/lib/staff";

export type LeaveRequestView = {
  id: string;
  type: LeaveType;
  status: LeaveStatus;
  startDate: Date;
  endDate: Date;
  reason: string | null;
  decisionNote: string | null;
  decidedAt: Date | null;
  requestedBy: { id: string; name: string };
  decidedBy: { id: string; name: string } | null;
};

/** Working days between two "YYYY-MM-DD" values, or null until both are real. */
function workingDays(start: string | null, end: string | null) {
  if (!start || !end) return null;

  const from = new Date(`${start}T00:00:00Z`);
  const to = new Date(`${end}T00:00:00Z`);

  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;

  return workingDaysBetween(from, to);
}

/**
 * Approves or rejects one request, after a short dialog with an optional
 * reason (SF-11, decision Q3): the server already accepts `decisionNote`.
 */
function DecideButton({
  schoolId,
  request,
  staffName,
  decision,
}: {
  schoolId: string;
  request: LeaveRequestView;
  staffName: string;
  decision: typeof LeaveStatus.APPROVED | typeof LeaveStatus.REJECTED;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const noteId = useId();
  const approve = decision === LeaveStatus.APPROVED;
  const days = workingDaysBetween(request.startDate, request.endDate);
  const what = `${staffName}'s ${LEAVE_TYPE_LABELS[request.type].toLowerCase()} leave`;

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const formData = new FormData(event.currentTarget);
    formData.set("leaveRequestId", request.id);
    formData.set("decision", decision);

    startTransition(async () => {
      const result = await decideLeaveRequestAction(schoolId, formData).catch(() => ({
        ok: false as const,
        error: "Nothing was decided: the connection dropped. Try again.",
      }));

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success(approve ? "Leave approved." : "Leave rejected.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <DialogTrigger
        render={<Button size="sm" variant={approve ? "outline" : "destructive"} />}
      >
        {approve ? <Check /> : <X />}
        {approve ? "Approve" : "Reject"}
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {approve ? "Approve" : "Reject"} {what}?
          </DialogTitle>
          <DialogDescription>
            {formatDate(request.startDate)} – {formatDate(request.endDate)},{" "}
            {days} {days === 1 ? "working day" : "working days"}. The decision is
            recorded under your name.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Field>
            <FieldLabel htmlFor={noteId}>
              Reason <span className="text-muted-foreground">(optional)</span>
            </FieldLabel>
            <Textarea id={noteId} name="decisionNote" rows={2} maxLength={500} />
            <FieldDescription>Shown with the decision on this page.</FieldDescription>
          </Field>

          {error ? (
            <Callout tone="danger" role="alert">
              {error}
            </Callout>
          ) : null}

          <DialogFooter>
            <DialogClose
              render={<Button type="button" variant="outline" disabled={pending} />}
            >
              Cancel
            </DialogClose>
            <Button
              type="submit"
              variant={approve ? "default" : "destructive-solid"}
              pending={pending}
              pendingLabel={approve ? "Approving…" : "Rejecting…"}
            >
              {approve ? <Check /> : <X />}
              {approve ? "Approve leave" : "Reject leave"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function LeavePanel({
  schoolId,
  staffMemberId,
  staffName,
  requests,
  canDecide,
}: {
  schoolId: string;
  staffMemberId: string;
  staffName: string;
  requests: LeaveRequestView[];
  canDecide: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  // Kigali's today, not UTC's.
  const today = kigaliIsoDate();
  const [startDate, setStartDate] = useState<string | null>(today);
  const [endDate, setEndDate] = useState<string | null>(today);
  // Shown before submitting (SF-19).
  const days = workingDays(startDate, endDate);

  function reset() {
    setErrors({});
    setFormError(null);
    setStartDate(today);
    setEndDate(today);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    formData.set("staffMemberId", staffMemberId);

    const parsed = createLeaveRequestSchema.safeParse(
      Object.fromEntries(formData),
    );

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      const result = await createLeaveRequestAction(schoolId, formData).catch(() => ({
        ok: false as const,
        error: "The request was not logged: the connection dropped. Try again.",
        fieldErrors: undefined,
      }));

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success("Leave request logged.");
      setOpen(false);
      reset();
      router.refresh();
    });
  }

  return (
    <section aria-label="Staff leave" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Leave</h2>
          <p className="text-sm text-muted-foreground">
            Requests and their decisions. Working days exclude weekends.
          </p>
        </div>

        <Dialog
          open={open}
          onOpenChange={(next) => {
            if (pending) return;
            setOpen(next);
            if (!next) reset();
          }}
        >
          <DialogTrigger
            render={
              <Button size="sm" variant="outline">
                <Plus /> Log request
              </Button>
            }
          />

          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Log a leave request</DialogTitle>
              <DialogDescription>
                Record a request for {staffName}. It starts as pending until an
                administrator decides.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={onSubmit} noValidate>
              <FieldGroup>
                <Field data-invalid={Boolean(errors.type)}>
                  <FieldLabel htmlFor="type">Type</FieldLabel>
                  <NativeSelect
                    id="type"
                    name="type"
                    defaultValue={LeaveType.ANNUAL}
                    aria-invalid={Boolean(errors.type)}
                  >
                    {Object.values(LeaveType).map((value) => (
                      <option key={value} value={value}>
                        {LEAVE_TYPE_LABELS[value]}
                      </option>
                    ))}
                  </NativeSelect>
                  <FieldError
                    errors={errors.type?.map((message) => ({ message }))}
                  />
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field data-invalid={Boolean(errors.startDate)}>
                    <FieldLabel htmlFor="startDate">From</FieldLabel>
                    <DateInput
                      id="startDate"
                      name="startDate"
                      defaultValue={today}
                      onValueChange={(typed) => setStartDate(typedDateToIso(typed))}
                      aria-invalid={Boolean(errors.startDate)}
                    />
                    <FieldError
                      errors={errors.startDate?.map((message) => ({ message }))}
                    />
                  </Field>

                  <Field data-invalid={Boolean(errors.endDate)}>
                    <FieldLabel htmlFor="endDate">To</FieldLabel>
                    <DateInput
                      id="endDate"
                      name="endDate"
                      defaultValue={today}
                      onValueChange={(typed) => setEndDate(typedDateToIso(typed))}
                      aria-invalid={Boolean(errors.endDate)}
                    />
                    <FieldError
                      errors={errors.endDate?.map((message) => ({ message }))}
                    />
                  </Field>
                </div>
                <p className="text-sm text-muted-foreground" aria-live="polite">
                  {days === null
                    ? "Enter both dates to see the working days."
                    : `${days} ${days === 1 ? "working day" : "working days"}, weekends not counted.`}
                </p>

                <Field>
                  <FieldLabel htmlFor="reason">
                    Reason{" "}
                    <span className="text-muted-foreground">(optional)</span>
                  </FieldLabel>
                  <Textarea id="reason" name="reason" rows={2} maxLength={500} />
                </Field>
              </FieldGroup>

              {formError ? (
                <Callout tone="danger" role="alert" className="mt-6">
                  {formError}
                </Callout>
              ) : null}

              <DialogFooter className="mt-6">
                <DialogClose
                  render={<Button type="button" variant="outline" disabled={pending} />}
                >
                  Cancel
                </DialogClose>
                <Button type="submit" pending={pending} pendingLabel="Saving…">
                  <Plus />
                  Log request
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {requests.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          No leave requests recorded.
        </p>
      ) : (
        <ul className="space-y-3">
          {requests.map((request) => {
            const requestDays = workingDaysBetween(request.startDate, request.endDate);

            return (
              <li
                key={request.id}
                className="rounded-xl bg-card p-4 ring-1 ring-border"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {LEAVE_TYPE_LABELS[request.type]}
                      <StatusBadge tone={LEAVE_STATUS_TONE[request.status]}>
                        {LEAVE_STATUS_LABELS[request.status]}
                      </StatusBadge>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {formatDate(request.startDate)} –{" "}
                      {formatDate(request.endDate)} ·{" "}
                      <span className="tabular-nums">{requestDays}</span>{" "}
                      {requestDays === 1 ? "working day" : "working days"}
                    </p>
                    {request.reason ? (
                      <p className="text-sm text-muted-foreground">
                        {request.reason}
                      </p>
                    ) : null}
                  </div>

                  {request.status === LeaveStatus.PENDING && canDecide ? (
                    <div className="flex items-center gap-2">
                      <DecideButton
                        schoolId={schoolId}
                        request={request}
                        staffName={staffName}
                        decision={LeaveStatus.APPROVED}
                      />
                      <DecideButton
                        schoolId={schoolId}
                        request={request}
                        staffName={staffName}
                        decision={LeaveStatus.REJECTED}
                      />
                    </div>
                  ) : null}
                </div>

                <p className="mt-3 border-t border-border pt-2 text-sm text-muted-foreground">
                  Requested by {request.requestedBy.name}
                  {request.decidedBy && request.decidedAt
                    ? ` · ${LEAVE_STATUS_LABELS[request.status].toLowerCase()} by ${request.decidedBy.name} on ${formatDate(request.decidedAt)}`
                    : ""}
                  {request.decisionNote ? ` · “${request.decisionNote}”` : ""}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
