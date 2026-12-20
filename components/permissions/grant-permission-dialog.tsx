"use client";

import { CircleCheck, DoorOpen, Loader2, Printer, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { grantPermissionAction } from "@/app/schools/[schoolId]/(workspace)/permissions/actions";
import { SmsEditor } from "@/components/messaging/sms-editor";
import { Callout } from "@/components/shared/callout";
import { DateTimeInput } from "@/components/shared/date-time-input";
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
import { Textarea } from "@/components/ui/textarea";
import { previewPermissionNoticeAction } from "@/lib/actions/notice-texts";
import { searchStudentsAction } from "@/lib/actions/student-search";
import { formatNumber, STUDENT_STATUS_LABELS } from "@/lib/format";
import { StudentStatus } from "@/lib/generated/prisma/enums";
import {
  backBySuggestions,
  permissionSlipHref,
  toKigaliDateTimeInput,
} from "@/lib/permissions";
import type { StudentSearchResult } from "@/lib/queries/students";
import { grantPermissionSchema } from "@/lib/schemas/permissions";

/**
 * Gives a student permission to leave the school.
 *
 * Who granted it is not on the form: the server records the signed-in user.
 * Texting the guardian is that person's choice, made here, and off unless
 * they tick it. An administrator may see the text and change it first
 * (`SmsEditor`, 2026-10-30).
 * The student is found by name or ID through the same school-scoped lookup as
 * the header search, since a school's whole roster is too long for a select.
 */
const DISCARD_MESSAGE = "Close without granting? What you entered will be lost.";

export function GrantPermissionDialog({
  schoolId,
  canTextGuardian,
  canEditSms,
  smsBalance = null,
}: {
  schoolId: string;
  /** False when Messaging is switched off for the school: no option at all. */
  canTextGuardian: boolean;
  /** Administrators and System Monitors see and may edit the text. */
  canEditSms: boolean;
  /** The school's SMS balance, shown beside "Text Parent 1" (PM-17). */
  smsBalance?: number | null;
}) {
  const [open, setOpen] = useState(false);
  // Set by the form: something typed and not yet granted, or a save running.
  const guard = useRef<{ dirty: boolean; pending: boolean }>({ dirty: false, pending: false });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          // Never mid-save, and not over typed input without asking (PM-17).
          if (guard.current.pending) return;
          if (guard.current.dirty && !window.confirm(DISCARD_MESSAGE)) return;
        }
        guard.current = { dirty: false, pending: false };
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={
          <Button>
            <DoorOpen /> Grant permission
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Grant permission to leave</DialogTitle>
          <DialogDescription>
            Recorded under your name as the person who gave the permission.
          </DialogDescription>
        </DialogHeader>

        {/* Mounted only while open, so every opening starts from a clean
            form with a fresh "now" as the departure time. */}
        <GrantPermissionForm
          schoolId={schoolId}
          canTextGuardian={canTextGuardian}
          canEditSms={canEditSms}
          smsBalance={smsBalance}
          onStateChange={(state) => {
            guard.current = state;
          }}
          onDone={() => {
            guard.current = { dirty: false, pending: false };
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function GrantPermissionForm({
  schoolId,
  canTextGuardian,
  canEditSms,
  smsBalance,
  onStateChange,
  onDone,
}: {
  schoolId: string;
  canTextGuardian: boolean;
  canEditSms: boolean;
  smsBalance: number | null;
  onStateChange: (state: { dirty: boolean; pending: boolean }) => void;
  onDone: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  /** Once granted, the dialog shows the slip instead of the form (PM-14). */
  const [granted, setGranted] = useState<{
    studentName: string;
    slipHref: string;
    notice: string | null;
  } | null>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [student, setStudent] = useState<StudentSearchResult | null>(null);
  const [notify, setNotify] = useState(false);
  /** The administrator's own wording, or null for the standard text. */
  const [smsBody, setSmsBody] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [now] = useState(() => toKigaliDateTimeInput(new Date()));
  /** "Leaves" as typed, for the Back by shortcuts. */
  const [leaves, setLeaves] = useState<string | null>(now);
  /** Set by a shortcut; the key remounts the field with it. */
  const [backBy, setBackBy] = useState({ key: 0, value: "" });
  const notifyId = useId();
  const errorRef = useRef<HTMLDivElement>(null);
  const suggestions = leaves ? backBySuggestions(leaves) : null;

  // Only a chosen student with a number on file can be texted. The server
  // checks the number again; this only keeps the option honest.
  const canNotify = student?.hasParent1Phone === true;
  const willNotify = canTextGuardian && notify && canNotify;

  /** The standard text, from the form as it is now. */
  function loadPreview() {
    const formData = new FormData(formRef.current ?? undefined);
    formData.set("studentId", student?.id ?? "");

    return previewPermissionNoticeAction(schoolId, formData);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    formData.set("studentId", student?.id ?? "");
    formData.set("notifyGuardian", willNotify ? "true" : "false");
    if (willNotify && smsBody !== null) formData.set("smsBody", smsBody);

    const parsed = grantPermissionSchema.safeParse(
      Object.fromEntries(formData),
    );

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    onStateChange({ dirty: true, pending: true });

    startTransition(async () => {
      // A dropped connection keeps everything typed, and says so (PM-15).
      const result = await grantPermissionAction(schoolId, formData).catch(() => ({
        ok: false as const,
        error:
          "The permission was not granted: the connection dropped. What you entered is kept; press Grant permission again.",
        fieldErrors: undefined,
      }));

      if (!result.ok) {
        onStateChange({ dirty: true, pending: false });
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        // Beside the button that was pressed, and focused (PM-15, SA-01).
        requestAnimationFrame(() => errorRef.current?.focus());
        return;
      }

      const notice = !result.notice
        ? null
        : result.notice.ok
          ? "Parent 1 was texted."
          : `Parent 1 was not texted: ${result.notice.error}`;

      if (result.notice && !result.notice.ok) {
        // The permission stands; only the text did not go.
        toast.warning(
          `Permission granted to ${result.studentName}, but Parent 1 was not texted: ${result.notice.error}`,
          { duration: 10_000 },
        );
      } else {
        toast.success(`Permission granted to ${result.studentName}.`);
      }

      // The slip is the first thing a student leaving now needs, so it stays
      // on screen instead of in a toast that goes (PM-14).
      onStateChange({ dirty: false, pending: false });
      setGranted({
        studentName: result.studentName,
        slipHref: permissionSlipHref(schoolId, result.permissionId),
        notice,
      });
      router.refresh();
    });
  }

  if (granted) {
    return (
      <div className="space-y-4">
        <div role="status" className="flex items-start gap-3 rounded-lg bg-success-soft px-3 py-3 text-success-strong">
          <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div className="space-y-1 text-sm">
            <p className="font-medium">Permission granted to {granted.studentName}.</p>
            {granted.notice ? <p>{granted.notice}</p> : null}
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Done
          </Button>
          <Button
            nativeButton={false}
            render={<a href={granted.slipHref} target="_blank" rel="noopener" />}
          >
            <Printer /> Open slip
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      onInput={() => onStateChange({ dirty: true, pending })}
      noValidate
    >
      <FieldGroup>
        <StudentPicker
          schoolId={schoolId}
          selected={student}
          onSelect={(next) => {
            setStudent(next);
            onStateChange({ dirty: true, pending });
            // Words written about one student are not sent about another.
            setSmsBody(null);
          }}
          errors={errors.studentId}
        />

        <Field data-invalid={Boolean(errors.destination)}>
          <FieldLabel htmlFor="destination">Going to</FieldLabel>
          <Input
            id="destination"
            name="destination"
            placeholder="e.g. King Faisal Hospital"
            maxLength={120}
            aria-invalid={Boolean(errors.destination)}
          />
          <FieldError
            errors={errors.destination?.map((message) => ({ message }))}
          />
        </Field>

        <Field data-invalid={Boolean(errors.reason)}>
          <FieldLabel htmlFor="reason">Reason</FieldLabel>
          <Textarea
            id="reason"
            name="reason"
            rows={2}
            maxLength={300}
            aria-invalid={Boolean(errors.reason)}
          />
          <FieldError errors={errors.reason?.map((message) => ({ message }))} />
        </Field>

        {/* Typed DD/MM/YYYY and 24-hour time, posting the same value as
            before (decision D2). */}
        <Field data-invalid={Boolean(errors.departsAt)}>
          <FieldLabel htmlFor="departsAt">Leaves</FieldLabel>
          <DateTimeInput
            id="departsAt"
            name="departsAt"
            defaultValue={now}
            onValueChange={setLeaves}
            aria-invalid={Boolean(errors.departsAt)}
          />
          <FieldError
            errors={errors.departsAt?.map((message) => ({ message }))}
          />
        </Field>

        <Field data-invalid={Boolean(errors.returnsBy)}>
          <FieldLabel htmlFor="returnsBy">Back by</FieldLabel>
          <DateTimeInput
            key={backBy.key}
            id="returnsBy"
            name="returnsBy"
            defaultValue={backBy.value}
            min={now.slice(0, 10)}
            aria-invalid={Boolean(errors.returnsBy)}
          />
          {/* Shortcuts from the departure; they only fill the field. */}
          {suggestions && suggestions.length > 0 ? (
            <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label="Back by shortcuts">
              {suggestions.map((suggestion) => (
                <Button
                  key={suggestion.label}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  onClick={() => {
                    setBackBy((current) => ({ key: current.key + 1, value: suggestion.value }));
                    onStateChange({ dirty: true, pending });
                  }}
                >
                  {suggestion.label}
                </Button>
              ))}
            </div>
          ) : null}
          <FieldError
            errors={errors.returnsBy?.map((message) => ({ message }))}
          />
        </Field>
        <FieldDescription>Dates as DD/MM/YYYY; times are Kigali time, 24-hour.</FieldDescription>

        {canTextGuardian ? (
          <div className="border-t border-border pt-4">
            <label
              htmlFor={notifyId}
              className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium has-disabled:cursor-not-allowed has-disabled:text-muted-foreground"
            >
              <Checkbox
                id={notifyId}
                checked={willNotify}
                disabled={!canNotify}
                onCheckedChange={(checked) => {
                  setNotify(checked === true);
                  setSmsBody(null);
                }}
              />
              Text Parent 1
            </label>
            <FieldDescription className="mt-1">
              {!student
                ? "Choose a student first."
                : !canNotify
                  ? "No Parent 1 phone number is on file for this student."
                  : willNotify
                    ? `Tells them where the student is going, when, the reason, and when they are due back. Paid from the school's SMS balance${
                        smsBalance !== null ? `: ${formatNumber(smsBalance)} left` : ""
                      }.`
                    : "Leave unticked to grant the permission without texting anyone."}
            </FieldDescription>
            {willNotify && canEditSms ? (
              <SmsEditor
                key={student?.id}
                load={loadPreview}
                onEditedChange={setSmsBody}
                error={errors.smsBody?.[0]}
              />
            ) : null}
          </div>
        ) : null}
      </FieldGroup>

      {formError ? (
        <div ref={errorRef} tabIndex={-1} className="mt-6 rounded-lg outline-none">
          <Callout tone="danger" role="alert">
            {formError}
          </Callout>
        </div>
      ) : null}

      <DialogFooter className="mt-6">
        <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
          Cancel
        </DialogClose>
        <Button type="submit" pending={pending} pendingLabel="Granting…">
          <DoorOpen />
          Grant permission
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Finds one student by name or ID. Debounced like the header search, and
 * guarded against out-of-order replies so a slow early keystroke cannot
 * replace newer results. Students who are not active are listed but cannot
 * be chosen, so the reason is visible rather than the student simply missing.
 */
function StudentPicker({
  schoolId,
  selected,
  onSelect,
  errors,
}: {
  schoolId: string;
  selected: StudentSearchResult | null;
  onSelect: (student: StudentSearchResult | null) => void;
  errors?: string[];
}) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StudentSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(0);

  function onChange(value: string) {
    setQuery(value);

    if (timer.current) {
      clearTimeout(timer.current);
    }

    if (value.trim().length < 2) {
      latest.current += 1;
      setResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    timer.current = setTimeout(async () => {
      const request = ++latest.current;
      const outcome = await searchStudentsAction(schoolId, value);

      if (request === latest.current) {
        setResults(outcome.ok ? outcome.students : []);
        setSearching(false);
      }
    }, 300);
  }

  if (selected) {
    return (
      <Field>
        <FieldLabel>Student</FieldLabel>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/40 px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{selected.name}</p>
            <p className="truncate font-mono text-xs text-muted-foreground">
              {selected.studentNumber}
              {selected.className ? ` · ${selected.className}` : ""}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onSelect(null)}
            aria-label={`Choose a different student instead of ${selected.name}`}
          >
            <X /> Change
          </Button>
        </div>
      </Field>
    );
  }

  const trimmed = query.trim();

  return (
    <Field data-invalid={Boolean(errors)}>
      <FieldLabel htmlFor={inputId}>Student</FieldLabel>
      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id={inputId}
          type="search"
          value={query}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Search by name or student ID"
          autoComplete="off"
          className="pl-8"
          aria-invalid={Boolean(errors)}
        />
      </div>
      <FieldError errors={errors?.map((message) => ({ message }))} />

      {trimmed.length >= 2 ? (
        <div aria-live="polite" className="text-sm">
          {searching ? (
            <p className="flex items-center gap-2 px-1 py-2 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Searching…
            </p>
          ) : results.length === 0 ? (
            <p className="px-1 py-2 text-muted-foreground">
              No students match “{trimmed}”.
            </p>
          ) : (
            <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {results.map((result) => {
                const active = result.status === StudentStatus.ACTIVE;

                return (
                  <li key={result.id}>
                    <button
                      type="button"
                      disabled={!active}
                      onClick={() => onSelect(result)}
                      className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left outline-none hover:bg-secondary focus-visible:bg-secondary focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {result.name}
                        </span>
                        <span className="block truncate font-mono text-xs text-muted-foreground">
                          {result.studentNumber}
                          {result.className ? ` · ${result.className}` : ""}
                        </span>
                      </span>
                      {!active ? (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {STUDENT_STATUS_LABELS[result.status]}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </Field>
  );
}
