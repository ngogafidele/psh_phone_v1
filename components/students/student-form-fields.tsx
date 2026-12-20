"use client";

import { TriangleAlert } from "lucide-react";
import { useState } from "react";

import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { DateInput } from "@/components/shared/date-input";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { GENDER_LABELS, STUDENT_STATUS_LABELS } from "@/lib/format";
import { Gender, StudentStatus } from "@/lib/generated/prisma/enums";
import { normaliseRwandanPhone } from "@/lib/messaging/provider";

/** What a form starts from. Dates as "YYYY-MM-DD", the way date inputs speak. */
export type StudentFormValues = {
  name: string;
  gender: Gender | "";
  dateOfBirth: string;
  admissionDate: string;
  status: StudentStatus;
  phone: string | null;
  email: string | null;
  parent1Name: string | null;
  parent1Phone: string | null;
  parent2Name: string | null;
  parent2Phone: string | null;
  district: string | null;
  sector: string | null;
  cell: string | null;
  village: string | null;
};

function Errors({ messages }: { messages?: string[] }) {
  return <FieldError errors={messages?.map((message) => ({ message }))} />;
}

const optional = <span className="text-muted-foreground">(optional)</span>;
// Marked, and announced through aria-required on the input (SA-03).
const required = (
  <span aria-hidden className="text-danger-strong">
    *
  </span>
);

/**
 * After a failed save, moves focus to the first field with an error, or to the
 * form's error message, so it is seen even at the bottom of a long form on a
 * phone (SA-01). Call it once the errors have rendered.
 */
export function focusFirstProblem(form: HTMLFormElement | null) {
  requestAnimationFrame(() => {
    form
      ?.querySelector<HTMLElement>('[aria-invalid="true"], [data-form-error]')
      ?.focus();
  });
}

export function StudentFormFields({
  defaults,
  errors,
  allContacts = false,
  idPrefix = "student",
  studentNumber,
}: {
  defaults: StudentFormValues;
  errors: Record<string, string[]>;
  allContacts?: boolean;
  /** Keeps label/input ids unique if two forms are ever on one page. */
  idPrefix?: string;
  /** The read-only ID slot: the issued number, or the next one for a new student. */
  studentNumber: { value: string; note: string };
}) {
  const id = (name: string) => `${idPrefix}-${name}`;

  // Not a validation error — a school may hold a landline — but a Parent 1
  // number that cannot receive SMS is worth knowing about while it is typed.
  // Parent 2 is never texted, so its number gets no such warning.
  const [parent1Phone, setParent1Phone] = useState(defaults.parent1Phone ?? "");
  // Checked once the field is left, not on every keystroke (SA-04).
  const [parent1PhoneLeft, setParent1PhoneLeft] = useState(false);
  const undiallable =
    parent1PhoneLeft &&
    parent1Phone.trim().length > 0 &&
    normaliseRwandanPhone(parent1Phone) === null;

  return (
    <FieldGroup>
      <p className="text-sm text-muted-foreground">
        Fields marked {required} are required.
      </p>

      {/* Grouped: the student, their parents, their home (SA-05). */}
      <FieldSet>
        <FieldLegend>Student</FieldLegend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel>Student ID</FieldLabel>
            <div className="flex h-9 items-center gap-2 rounded-lg border border-dashed border-input px-2.5 pointer-coarse:h-11">
              <span className="font-mono text-sm">{studentNumber.value}</span>
              <span className="text-xs text-muted-foreground">{studentNumber.note}</span>
            </div>
          </Field>

          <Field data-invalid={Boolean(errors.gender)}>
            <FieldLabel htmlFor={id("gender")}>Gender {optional}</FieldLabel>
            <NativeSelect
              id={id("gender")}
              name="gender"
              defaultValue={defaults.gender}
              aria-invalid={Boolean(errors.gender)}
            >
              {/* Selectable, so editing can clear a gender as well as set one. */}
              <option value="">Not given</option>
              {Object.values(Gender).map((value) => (
                <option key={value} value={value}>
                  {GENDER_LABELS[value]}
                </option>
              ))}
            </NativeSelect>
            <Errors messages={errors.gender} />
          </Field>
        </div>

        <Field data-invalid={Boolean(errors.name)}>
          <FieldLabel htmlFor={id("name")}>Name {required}</FieldLabel>
          <Input
            id={id("name")}
            name="name"
            defaultValue={defaults.name}
            aria-required="true"
            autoComplete="off"
            placeholder="Surname first, e.g. Mugisha Jean Paul"
            aria-invalid={Boolean(errors.name)}
          />
          <Errors messages={errors.name} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field data-invalid={Boolean(errors.dateOfBirth)}>
            <FieldLabel htmlFor={id("dateOfBirth")}>Date of birth {optional}</FieldLabel>
            <DateInput
              id={id("dateOfBirth")}
              name="dateOfBirth"
              defaultValue={defaults.dateOfBirth}
              aria-invalid={Boolean(errors.dateOfBirth)}
            />
            <Errors messages={errors.dateOfBirth} />
          </Field>

          <Field data-invalid={Boolean(errors.admissionDate)}>
            <FieldLabel htmlFor={id("admissionDate")}>Admission date {optional}</FieldLabel>
            <DateInput
              id={id("admissionDate")}
              name="admissionDate"
              defaultValue={defaults.admissionDate}
              aria-invalid={Boolean(errors.admissionDate)}
            />
            <Errors messages={errors.admissionDate} />
          </Field>

          <Field>
            <FieldLabel htmlFor={id("status")}>Status</FieldLabel>
            {defaults.status === StudentStatus.EXPELLED ? (
              // Set by a discipline decision, and taken back only by deleting
              // it (2026-11-28): shown, not offered. Nothing is posted; the
              // action keeps Expelled.
              <>
                <NativeSelect id={id("status")} defaultValue={defaults.status} disabled>
                  <option value={StudentStatus.EXPELLED}>
                    {STUDENT_STATUS_LABELS[StudentStatus.EXPELLED]}
                  </option>
                </NativeSelect>
                <FieldDescription>
                  Set by a discipline decision. Deleting the decision changes it back.
                </FieldDescription>
              </>
            ) : (
              <NativeSelect id={id("status")} name="status" defaultValue={defaults.status}>
                {Object.values(StudentStatus)
                  .filter((value) => value !== StudentStatus.EXPELLED)
                  .map((value) => (
                    <option key={value} value={value}>
                      {STUDENT_STATUS_LABELS[value]}
                    </option>
                  ))}
              </NativeSelect>
            )}
          </Field>
        </div>

        {allContacts ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={Boolean(errors.phone)}>
              <FieldLabel htmlFor={id("phone")}>Student phone {optional}</FieldLabel>
              <Input
                id={id("phone")}
                name="phone"
                type="tel"
                defaultValue={defaults.phone ?? ""}
                aria-invalid={Boolean(errors.phone)}
              />
              <Errors messages={errors.phone} />
            </Field>

            <Field data-invalid={Boolean(errors.email)}>
              <FieldLabel htmlFor={id("email")}>Student email {optional}</FieldLabel>
              <Input
                id={id("email")}
                name="email"
                type="email"
                defaultValue={defaults.email ?? ""}
                aria-invalid={Boolean(errors.email)}
              />
              <Errors messages={errors.email} />
            </Field>
          </div>
        ) : null}
      </FieldSet>

      <FieldSet>
        <FieldLegend>Parents / guardians</FieldLegend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={Boolean(errors.parent1Name)}>
            <FieldLabel htmlFor={id("parent1Name")}>Parent 1 {optional}</FieldLabel>
            <Input
              id={id("parent1Name")}
              name="parent1Name"
              defaultValue={defaults.parent1Name ?? ""}
              aria-invalid={Boolean(errors.parent1Name)}
            />
            <Errors messages={errors.parent1Name} />
          </Field>

          <Field data-invalid={Boolean(errors.parent1Phone)}>
            <FieldLabel htmlFor={id("parent1Phone")}>Parent 1 phone {optional}</FieldLabel>
            <Input
              id={id("parent1Phone")}
              name="parent1Phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={parent1Phone}
              onChange={(event) => setParent1Phone(event.target.value)}
              onBlur={() => setParent1PhoneLeft(true)}
              aria-describedby={`${id("parent1Phone-help")}${undiallable ? ` ${id("parent1Phone-hint")}` : ""}`}
              aria-invalid={Boolean(errors.parent1Phone)}
            />
            <FieldDescription id={id("parent1Phone-help")}>
              Rwandan mobile, e.g. 0788 123 456. Messages to parents go here.
            </FieldDescription>
            {undiallable ? (
              <p
                id={id("parent1Phone-hint")}
                className="flex items-start gap-1.5 text-sm text-warning-strong"
              >
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                Not a Rwandan mobile number, so SMS to Parent 1 cannot reach it.
              </p>
            ) : null}
            <Errors messages={errors.parent1Phone} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={Boolean(errors.parent2Name)}>
            <FieldLabel htmlFor={id("parent2Name")}>Parent 2 {optional}</FieldLabel>
            <Input
              id={id("parent2Name")}
              name="parent2Name"
              defaultValue={defaults.parent2Name ?? ""}
              aria-invalid={Boolean(errors.parent2Name)}
            />
            <Errors messages={errors.parent2Name} />
          </Field>

          <Field data-invalid={Boolean(errors.parent2Phone)}>
            <FieldLabel htmlFor={id("parent2Phone")}>Parent 2 phone {optional}</FieldLabel>
            <Input
              id={id("parent2Phone")}
              name="parent2Phone"
              type="tel"
              defaultValue={defaults.parent2Phone ?? ""}
              aria-invalid={Boolean(errors.parent2Phone)}
            />
            <Errors messages={errors.parent2Phone} />
          </Field>
        </div>

      </FieldSet>

      {/* Where the student lives, by Rwanda's administrative levels. */}
      <FieldSet>
        <FieldLegend>Home address</FieldLegend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              ["district", "District"],
              ["sector", "Sector"],
              ["cell", "Cell"],
              ["village", "Village"],
            ] as const
          ).map(([field, label]) => (
            <Field key={field} data-invalid={Boolean(errors[field])}>
              <FieldLabel htmlFor={id(field)}>
                {label} {optional}
              </FieldLabel>
              <Input
                id={id(field)}
                name={field}
                defaultValue={defaults[field] ?? ""}
                aria-invalid={Boolean(errors[field])}
              />
              <Errors messages={errors[field]} />
            </Field>
          ))}
        </div>
      </FieldSet>
    </FieldGroup>
  );
}
