"use client";

import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { updateSchoolProfileAction } from "@/app/schools/[schoolId]/(workspace)/settings/actions";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/shared/callout";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatKigaliTime } from "@/lib/format";
import { schoolProfileSchema } from "@/lib/schemas/school";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";

export type SchoolProfileValues = {
  name: string;
  location: string;
  phone: string | null;
  email: string | null;
  postalAddress: string | null;
};

const FIELDS: {
  name: keyof SchoolProfileValues;
  label: string;
  placeholder?: string;
  description?: string;
  type?: string;
  required?: boolean;
  autoComplete?: string;
}[] = [
  { name: "name", label: "School name", required: true, description: "Shown on every page, report card and SMS." },
  { name: "location", label: "Location", placeholder: "Nyamirambo, Kigali", required: true },
  {
    name: "phone",
    label: "Phone",
    placeholder: "0788 123 456",
    type: "tel",
    autoComplete: "tel",
    description: "Printed on report cards, so parents know whom to call.",
  },
  {
    name: "email",
    label: "Email",
    placeholder: "info@school.rw",
    type: "email",
    autoComplete: "email",
    description: "Printed on report cards.",
  },
  { name: "postalAddress", label: "P.O. Box", placeholder: "P.O. Box 123 Kigali" },
];

/**
 * The school's name, location and contact details (Settings, 2026-11-09).
 * Checked here for quick feedback and again by the action, which decides.
 * The phone, email and P.O. Box are optional and printed on report cards.
 */
export function SchoolProfileForm({ schoolId, values }: { schoolId: string; values: SchoolProfileValues }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  // Unsaved / saved, as the marks page shows it (SE-01).
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  useUnsavedGuard(dirty, "Leave without saving the school's details?");

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setErrors({});

    const formData = new FormData(event.currentTarget);
    const parsed = schoolProfileSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      const result = await updateSchoolProfileAction(schoolId, formData).catch(() => ({
        ok: false as const,
        error: "Not saved: the connection dropped. Your changes are kept; try again.",
        fieldErrors: undefined,
      }));

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(result.message);
      setDirty(false);
      setSavedAt(new Date());
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} onInput={() => setDirty(true)} noValidate>
      <FieldGroup>
        {formError ? (
          <Callout tone="danger" role="alert">
            {formError}
          </Callout>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map((field) => (
            <Field key={field.name} data-invalid={Boolean(errors[field.name])}>
              <FieldLabel htmlFor={`school-${field.name}`}>
                {field.label}
                {field.required ? null : <span className="font-normal text-muted-foreground">(optional)</span>}
              </FieldLabel>
              <Input
                id={`school-${field.name}`}
                name={field.name}
                type={field.type ?? "text"}
                defaultValue={values[field.name] ?? ""}
                placeholder={field.placeholder}
                autoComplete={field.autoComplete}
                aria-invalid={Boolean(errors[field.name])}
              />
              {field.description ? <FieldDescription>{field.description}</FieldDescription> : null}
              <FieldError errors={errors[field.name]?.map((message) => ({ message }))} />
            </Field>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {dirty
              ? "Unsaved changes"
              : savedAt
                ? `Saved ${formatKigaliTime(savedAt)}`
                : ""}
          </p>
          <Button type="submit" pending={pending} pendingLabel="Saving…">
            <Save />
            Save details
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
