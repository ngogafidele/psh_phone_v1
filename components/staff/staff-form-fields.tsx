"use client";

import { useState } from "react";

import { DateInput } from "@/components/shared/date-input";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  EMPLOYMENT_TYPE_LABELS,
  GENDER_LABELS,
  STAFF_POSITION_LABELS,
} from "@/lib/format";
import {
  EmploymentType,
  Gender,
  StaffPosition,
} from "@/lib/generated/prisma/enums";

/**
 * The staff record's fields, shared by Add Staff and Edit details so the two
 * can never disagree. Uncontrolled: each input starts from `defaults` and is
 * read back through FormData.
 */

/** Dates as "YYYY-MM-DD"; empty strings for blank optional fields. */
export type StaffFormValues = {
  name: string;
  gender: Gender | "";
  dateOfBirth: string;
  phone: string;
  email: string;
  position: StaffPosition;
  /** The typed title when the position is Other. */
  positionOther: string;
  employmentType: EmploymentType;
  department: string;
  qualification: string;
  hireDate: string;
};

export function Errors({ messages }: { messages?: string[] }) {
  return <FieldError errors={messages?.map((message) => ({ message }))} />;
}

export const optional = <span className="text-muted-foreground">(optional)</span>;
// Marked, and announced through aria-required on the input (SF-05).
export const required = (
  <span aria-hidden className="text-danger-strong">
    *
  </span>
);

export function StaffFormFields({
  idPrefix,
  errors,
  defaults,
  staffNumber,
  emailRequired = false,
  autoFocusName = false,
  positionLabels = STAFF_POSITION_LABELS,
}: {
  idPrefix: string;
  errors: Record<string, string[]>;
  defaults: StaffFormValues;
  /** The ID shown read-only, with a note on why it cannot be typed. */
  staffNumber: { value: string; note: string };
  /** Drops "(optional)" from Email, e.g. when a login needs it. */
  emailRequired?: boolean;
  autoFocusName?: boolean;
  /** The school's position labels (`positionLabelsFor`): a TVET school's head teacher is the School Manager. */
  positionLabels?: Record<StaffPosition, string>;
}) {
  const id = (name: string) => `${idPrefix}-${name}`;
  // Only to show the title field for Other; the select stays uncontrolled.
  const [position, setPosition] = useState(defaults.position);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel>Staff ID</FieldLabel>
          <div className="flex h-9 items-center gap-2 rounded-lg border border-dashed border-input px-2.5 pointer-coarse:h-11">
            <span className="font-mono text-sm">{staffNumber.value}</span>
            <span className="text-xs text-muted-foreground">{staffNumber.note}</span>
          </div>
        </Field>

        <Field data-invalid={Boolean(errors.gender)}>
          <FieldLabel htmlFor={id("gender")}>Gender {required}</FieldLabel>
          <NativeSelect
            id={id("gender")}
            name="gender"
            defaultValue={defaults.gender}
            aria-invalid={Boolean(errors.gender)}
          >
            <option value="" disabled>
              Choose
            </option>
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
          autoFocus={autoFocusName}
        />
        <Errors messages={errors.name} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field data-invalid={Boolean(errors.position)}>
          <FieldLabel htmlFor={id("position")}>Position {required}</FieldLabel>
          <NativeSelect
            id={id("position")}
            name="position"
            defaultValue={defaults.position}
            onChange={(event) => setPosition(event.target.value as StaffPosition)}
            aria-invalid={Boolean(errors.position)}
          >
            {Object.values(StaffPosition).map((value) => (
              <option key={value} value={value}>
                {positionLabels[value]}
              </option>
            ))}
          </NativeSelect>
          <Errors messages={errors.position} />
        </Field>

        <Field data-invalid={Boolean(errors.employmentType)}>
          <FieldLabel htmlFor={id("employmentType")}>Employment {required}</FieldLabel>
          <NativeSelect
            id={id("employmentType")}
            name="employmentType"
            defaultValue={defaults.employmentType}
            aria-invalid={Boolean(errors.employmentType)}
          >
            {Object.values(EmploymentType).map((value) => (
              <option key={value} value={value}>
                {EMPLOYMENT_TYPE_LABELS[value]}
              </option>
            ))}
          </NativeSelect>
          <Errors messages={errors.employmentType} />
        </Field>

        <Field data-invalid={Boolean(errors.hireDate)}>
          <FieldLabel htmlFor={id("hireDate")}>Hire date {required}</FieldLabel>
          <DateInput
            id={id("hireDate")}
            name="hireDate"
            defaultValue={defaults.hireDate}
            aria-invalid={Boolean(errors.hireDate)}
          />
          <Errors messages={errors.hireDate} />
        </Field>
      </div>

      {position === StaffPosition.OTHER ? (
        <Field data-invalid={Boolean(errors.positionOther)}>
          <FieldLabel htmlFor={id("positionOther")}>Position title {required}</FieldLabel>
          <Input
            id={id("positionOther")}
            name="positionOther"
            defaultValue={defaults.positionOther}
            aria-required="true"
            autoComplete="off"
            maxLength={60}
            placeholder="e.g. Driver, Nurse, Security guard"
            aria-invalid={Boolean(errors.positionOther)}
          />
          <Errors messages={errors.positionOther} />
        </Field>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Field>
          <FieldLabel htmlFor={id("department")}>
            Department {optional}
          </FieldLabel>
          <Input
            id={id("department")}
            name="department"
            defaultValue={defaults.department}
            placeholder="Sciences"
          />
        </Field>

        <Field>
          <FieldLabel htmlFor={id("qualification")}>
            Qualification {optional}
          </FieldLabel>
          <Input
            id={id("qualification")}
            name="qualification"
            defaultValue={defaults.qualification}
            placeholder="BSc Education"
          />
        </Field>

        <Field data-invalid={Boolean(errors.dateOfBirth)}>
          <FieldLabel htmlFor={id("dateOfBirth")}>
            Date of birth {optional}
          </FieldLabel>
          <DateInput
            id={id("dateOfBirth")}
            name="dateOfBirth"
            defaultValue={defaults.dateOfBirth || undefined}
            aria-invalid={Boolean(errors.dateOfBirth)}
          />
          <Errors messages={errors.dateOfBirth} />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={Boolean(errors.phone)}>
          <FieldLabel htmlFor={id("phone")}>Phone {optional}</FieldLabel>
          <Input
            id={id("phone")}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            defaultValue={defaults.phone}
            aria-describedby={id("phone-help")}
            aria-invalid={Boolean(errors.phone)}
          />
          <FieldDescription id={id("phone-help")}>
            e.g. 0788 123 456
          </FieldDescription>
          <Errors messages={errors.phone} />
        </Field>

        <Field data-invalid={Boolean(errors.email)}>
          <FieldLabel htmlFor={id("email")}>
            Email {emailRequired ? null : optional}
          </FieldLabel>
          <Input
            id={id("email")}
            name="email"
            type="email"
            defaultValue={defaults.email}
            aria-invalid={Boolean(errors.email)}
          />
          <Errors messages={errors.email} />
        </Field>
      </div>
    </>
  );
}
