"use client";

import { Pencil, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  updateStaffMemberAction,
  type ActionResult,
} from "@/app/schools/[schoolId]/(workspace)/staff/actions";
import { Callout } from "@/components/shared/callout";
import { DateInput } from "@/components/shared/date-input";
import {
  Errors,
  required,
  StaffFormFields,
  type StaffFormValues,
} from "@/components/staff/staff-form-fields";
import { focusFirstProblem } from "@/components/students/student-form-fields";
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
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { STAFF_STATUS_LABELS } from "@/lib/format";
import { StaffPosition, StaffStatus } from "@/lib/generated/prisma/enums";
import type { StaffTeachingLoad } from "@/lib/queries/staff";
import { updateStaffMemberSchema } from "@/lib/schemas/staff";
import { hasLeft, isInPost, staffEditEffects } from "@/lib/staff";

const DISCARD_MESSAGE = "Close without saving? Your changes will be lost.";

export type StaffLoginForEdit = {
  /** False when the login is shared with another school or an administrator. */
  changes: boolean;
  email: string | null;
  /** Signs in with its email: it has no username and has set its password. */
  signsInWithEmail: boolean;
};

/**
 * Edits a staff member's details (2026-12-11), with what a change of status or
 * position will do said before saving. Rendered only for administrators and
 * System Monitors; `updateStaffMemberAction` decides again on its own.
 */
export function EditStaffDialog({
  schoolId,
  staffMemberId,
  staffNumber,
  staffName,
  values,
  load,
  login,
  isSelf,
  subjectWord,
  subjectsWord,
  positionLabels,
}: {
  schoolId: string;
  staffMemberId: string;
  staffNumber: string;
  staffName: string;
  values: StaffFormValues & { status: StaffStatus; endDate: string };
  load: StaffTeachingLoad;
  /** Null when the staff member has no login. */
  login: StaffLoginForEdit | null;
  /** The signed-in user's own staff record: they cannot suspend themselves. */
  isSelf: boolean;
  /** "subject"/"subjects", or "module"/"modules" at a TVET school. */
  subjectWord: string;
  subjectsWord: string;
  /** The school's position labels (`positionLabelsFor`). */
  positionLabels?: Record<StaffPosition, string>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  // Read back from the form as it changes, for the notes on what saving does.
  const [status, setStatus] = useState<StaffStatus>(values.status);
  const [position, setPosition] = useState<StaffPosition>(values.position);
  const [email, setEmail] = useState(values.email);
  const formRef = useRef<HTMLFormElement>(null);

  function reset() {
    setErrors({});
    setFormError(null);
    setStatus(values.status);
    setPosition(values.position);
    setEmail(values.email);
  }

  function readForm() {
    const form = formRef.current;
    if (!form) return;
    const data = new FormData(form);
    setStatus((data.get("status") as StaffStatus | null) ?? values.status);
    setPosition((data.get("position") as StaffPosition | null) ?? values.position);
    setEmail(String(data.get("email") ?? "").trim().toLowerCase());
  }

  function handle(result: ActionResult) {
    if (!result.ok) {
      setFormError(result.error);
      setErrors(result.fieldErrors ?? {});
      focusFirstProblem(formRef.current);
      return;
    }

    toast.success(`${staffName}'s details saved.`);
    setOpen(false);
    setDirty(false);
    reset();
    router.refresh();
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    const parsed = updateStaffMemberSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      focusFirstProblem(formRef.current);
      return;
    }

    startTransition(async () => {
      handle(await updateStaffMemberAction(schoolId, staffMemberId, formData));
    });
  }

  const effects = staffEditEffects(
    { status: values.status, position: values.position },
    { status, position },
  );
  const leaving = hasLeft(status);
  const today = new Date().toISOString().slice(0, 10);
  const id = (name: string) => `edit-staff-${staffMemberId}-${name}`;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          // Never mid-save, and not over unsaved edits without asking (SA-06).
          if (pending) return;
          if (dirty && !window.confirm(DISCARD_MESSAGE)) return;
          reset();
          setDirty(false);
        }
        setOpen(next);
      }}
    >
      <DialogTrigger render={<Button variant="outline" />}>
        <Pencil />
        Edit details
      </DialogTrigger>

      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit {staffName}</DialogTitle>
          <DialogDescription>
            The staff ID stays as issued. Posts, the login&apos;s role and its password
            are changed from the profile.
          </DialogDescription>
        </DialogHeader>

        <form
          ref={formRef}
          onSubmit={onSubmit}
          onInput={() => setDirty(true)}
          onChange={readForm}
          noValidate
        >
          <FieldGroup>
            <StaffFormFields
              idPrefix={`edit-staff-${staffMemberId}`}
              errors={errors}
              defaults={values}
              staffNumber={{ value: staffNumber, note: "cannot be changed" }}
              positionLabels={positionLabels}
            />

            <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.status)}>
                <FieldLabel htmlFor={id("status")}>Status {required}</FieldLabel>
                <NativeSelect
                  id={id("status")}
                  name="status"
                  defaultValue={values.status}
                  aria-invalid={Boolean(errors.status)}
                  aria-describedby={isSelf ? id("status-help") : undefined}
                >
                  {Object.values(StaffStatus).map((value) => (
                    <option key={value} value={value} disabled={isSelf && !isInPost(value)}>
                      {STAFF_STATUS_LABELS[value]}
                    </option>
                  ))}
                </NativeSelect>
                {isSelf ? (
                  <FieldDescription id={id("status-help")}>
                    Another administrator can mark you as suspended or as having left.
                  </FieldDescription>
                ) : null}
                <Errors messages={errors.status} />
              </Field>

              {leaving ? (
                <Field data-invalid={Boolean(errors.endDate)}>
                  <FieldLabel htmlFor={id("endDate")}>End date {required}</FieldLabel>
                  <DateInput
                    id={id("endDate")}
                    name="endDate"
                    defaultValue={values.endDate || today}
                    aria-invalid={Boolean(errors.endDate)}
                    aria-describedby={id("endDate-help")}
                  />
                  <FieldDescription id={id("endDate-help")}>
                    The day they stopped working here.
                  </FieldDescription>
                  <Errors messages={errors.endDate} />
                </Field>
              ) : null}
            </div>

            <SaveNotes
              staffName={staffName}
              effects={effects}
              leaving={leaving}
              load={load}
              login={login}
              newEmail={email}
              subjectWord={subjectWord}
              subjectsWord={subjectsWord}
            />
          </FieldGroup>

          {formError ? (
            // Beside the Save button and focused, so it is seen (SA-01).
            <div data-form-error tabIndex={-1} className="mt-6 rounded-lg outline-none">
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            </div>
          ) : null}

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
              Cancel
            </DialogClose>
            <Button type="submit" pending={pending} pendingLabel="Saving…">
              <Save />
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function count(value: number, one: string, many: string) {
  return `${value} ${value === 1 ? one : many}`;
}

/** What saving will do beyond the fields, in words, before it is done. */
function SaveNotes({
  staffName,
  effects,
  leaving,
  load,
  login,
  newEmail,
  subjectWord,
  subjectsWord,
}: {
  staffName: string;
  effects: ReturnType<typeof staffEditEffects>;
  leaving: boolean;
  load: StaffTeachingLoad;
  login: StaffLoginForEdit | null;
  newEmail: string;
  subjectWord: string;
  subjectsWord: string;
}) {
  const warnings: string[] = [];
  const notes: string[] = [];

  if (effects.endsTeaching && load.posts + load.subjects + load.lessons > 0) {
    const ends = [
      load.posts > 0 ? count(load.posts, "teaching post", "teaching posts") : null,
      load.subjects > 0 ? `${count(load.subjects, subjectWord, subjectsWord)} they teach on a level` : null,
    ].filter(Boolean);
    const parts = [
      ends.length > 0 ? `ends ${ends.join(" and ")}` : null,
      load.lessons > 0
        ? `takes them off ${count(load.lessons, "lesson", "lessons")} on the timetable, which stay without a teacher`
        : null,
    ].filter(Boolean);
    warnings.push(`Saving ${parts.join(", and ")}. Ended posts stay in their history.`);
  }

  if (login && effects.endsAccess) {
    warnings.push(
      leaving
        ? "Their login loses access to this school, and an account link they have not used stops working unless they belong to another school."
        : "Their login cannot open this school while they are suspended.",
    );
  }

  if (login && effects.restoresAccess) {
    notes.push("Their login can open this school again. Posts ended earlier are not brought back.");
  }

  if (login && !login.changes) {
    notes.push(
      "Their login is also used at another school or as an administrator, so it keeps its own name, email and phone. Only this staff record changes.",
    );
  } else if (login?.signsInWithEmail && newEmail && newEmail !== login.email) {
    warnings.push(`${staffName} will sign in with ${newEmail} from now on, instead of ${login.email}.`);
  } else if (login) {
    notes.push("Their login takes the new name, email and phone.");
  }

  if (warnings.length === 0 && notes.length === 0) {
    return null;
  }

  return (
    <div className="space-y-2" role="status">
      {warnings.length > 0 ? (
        <Callout tone="warning">
          <ul className="space-y-1">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Callout>
      ) : null}
      {notes.length > 0 ? (
        <Callout tone="info">
          <ul className="space-y-1">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </Callout>
      ) : null}
    </div>
  );
}
