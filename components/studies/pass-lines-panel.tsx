"use client";

import { Loader2, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { savePassLinesAction } from "@/app/schools/[schoolId]/(workspace)/studies/tvet-actions";
import { Callout } from "@/components/shared/callout";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { PassLines } from "@/lib/marks";

const FIELDS: { key: keyof PassLines; label: string }[] = [
  { key: "complementary", label: "Complementary modules" },
  { key: "general", label: "General modules" },
  { key: "specific", label: "Specific modules" },
];

/**
 * A TVET school's pass lines for the current academic year (2026-12-09): the
 * percentage a module's annual mark, or its re-assessment, must reach to be
 * Competent. Managers change them; everyone else reads them.
 */
export function PassLinesPanel({
  schoolId,
  lines,
  yearName,
  note,
  canManage,
}: {
  schoolId: string;
  lines: PassLines;
  /** The current academic year; null when there is none. */
  yearName: string | null;
  /** Where the lines come from, in words. */
  note: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      const result = await savePassLinesAction(schoolId, formData);
      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }
      toast.success("Pass lines saved.");
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="studies-pass-lines" className="space-y-3">
      <div>
        <h2 id="studies-pass-lines" className="text-base font-semibold tracking-tight md:text-lg">
          Pass lines{yearName ? <span className="font-normal text-muted-foreground"> · {yearName}</span> : null}
        </h2>
        <p className="text-sm text-muted-foreground">
          A module is Competent (C) when its annual mark, or its re-assessment, reaches its line; otherwise Not Yet
          Competent (NYC). {note}
        </p>
      </div>

      {canManage && yearName ? (
        <form onSubmit={onSubmit} noValidate className="rounded-xl bg-card p-4 ring-1 ring-border">
          {formError ? (
            <Callout tone="danger" role="alert" className="mb-4">
              {formError}
            </Callout>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            {FIELDS.map((field) => (
              <Field key={field.key} data-invalid={Boolean(errors[field.key])}>
                <FieldLabel htmlFor={`pass-line-${field.key}`}>{field.label}</FieldLabel>
                <div className="flex items-center gap-2">
                  <Input
                    id={`pass-line-${field.key}`}
                    name={field.key}
                    inputMode="numeric"
                    defaultValue={lines[field.key]}
                    className="w-20 tabular-nums"
                    aria-invalid={Boolean(errors[field.key])}
                  />
                  <span className="text-sm text-muted-foreground">%</span>
                </div>
                <FieldError errors={errors[field.key]?.map((message) => ({ message }))} />
              </Field>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">Changes apply to {yearName} only; earlier years keep theirs.</p>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Save />}
              Save pass lines
            </Button>
          </div>
        </form>
      ) : (
        <dl className="grid gap-2 rounded-xl bg-card p-4 ring-1 ring-border sm:grid-cols-3">
          {FIELDS.map((field) => (
            <div key={field.key}>
              <dt className="text-sm text-muted-foreground">{field.label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{lines[field.key]}%</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
