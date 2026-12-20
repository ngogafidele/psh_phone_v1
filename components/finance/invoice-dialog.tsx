"use client";

import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { createInvoiceAction, updateInvoiceAction } from "@/app/system/invoice-actions";
import { Callout } from "@/components/shared/callout";
import { DateInput } from "@/components/shared/date-input";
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
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { formatFrancs, parseFrancs } from "@/lib/finance";
import { addDays, MAX_INVOICE_LINES, PAYMENT_DAYS } from "@/lib/invoices";
import type { InvoiceFormValues, InvoiceTermOption } from "@/lib/queries/invoices";
import { toast } from "@/lib/toast";

type LineDraft = { key: number; description: string; quantity: string; unitPrice: string };

let nextKey = 1;
const draft = (line?: { description: string; quantity: number; unitPrice: number }): LineDraft => ({
  key: nextKey++,
  description: line?.description ?? "",
  quantity: line ? String(line.quantity) : "1",
  unitPrice: line ? String(line.unitPrice) : "",
});

/** The running total as typed; lines not yet valid count as nothing. */
function typedTotal(lines: LineDraft[]) {
  return lines.reduce((sum, line) => {
    const quantity = /^\d+$/.test(line.quantity.trim()) ? Number(line.quantity) : 0;
    return sum + quantity * (parseFrancs(line.unitPrice) ?? 0);
  }, 0);
}

/**
 * Makes an invoice to a school, or edits one (2026-12-02): the school and,
 * optionally, the term it is for; the issue and due dates (due 30 days after
 * by default, as the Service Agreement says); the lines, each typed; and a
 * note printed on it. The number is given on saving and never changes.
 */
export function InvoiceDialog({
  schools,
  termsBySchool,
  today,
  existing,
  trigger,
}: {
  schools: { id: string; name: string }[];
  termsBySchool: Record<string, InvoiceTermOption[]>;
  /** Kigali's "YYYY-MM-DD", the default issue date. */
  today: string;
  existing?: InvoiceFormValues;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [schoolId, setSchoolId] = useState(existing?.schoolId ?? "");
  const [termId, setTermId] = useState(existing?.termId ?? "");
  const [lines, setLines] = useState<LineDraft[]>(() => (existing ? existing.lines.map(draft) : [draft()]));
  // A fresh form each time it opens: DateInput keeps what it was given first.
  const [formKey, setFormKey] = useState(0);
  const prefix = existing ? `invoice-${existing.id}` : "invoice-new";
  const terms = schoolId ? (termsBySchool[schoolId] ?? []) : [];

  function onOpenChange(next: boolean) {
    if (next) {
      setErrors({});
      setFormError(null);
      setSchoolId(existing?.schoolId ?? "");
      setTermId(existing?.termId ?? "");
      setLines(existing ? existing.lines.map(draft) : [draft()]);
      setFormKey((key) => key + 1);
    }
    setOpen(next);
  }

  function chooseSchool(id: string) {
    setSchoolId(id);
    // A new school starts on its current term, as most invoices are for it.
    setTermId(termsBySchool[id]?.find((term) => term.isCurrent)?.id ?? "");
  }

  function setLine(key: number, field: "description" | "quantity" | "unitPrice", value: string) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, [field]: value } : line)));
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    formData.set(
      "lines",
      JSON.stringify(lines.map(({ description, quantity, unitPrice }) => ({ description, quantity, unitPrice }))),
    );
    if (existing) formData.set("invoiceId", existing.id);

    startTransition(async () => {
      const result = existing ? await updateInvoiceAction(formData) : await createInvoiceAction(formData);
      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }
      toast.success(existing ? `Invoice ${existing.number} saved.` : `Invoice ${result.number ?? ""} made.`);
      setOpen(false);
      router.refresh();
    });
  }

  const errorsOf = (field: string) => errors[field]?.map((message) => ({ message }));
  const total = typedTotal(lines);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={trigger as React.ReactElement} />

      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{existing ? `Edit invoice ${existing.number}` : "New invoice"}</DialogTitle>
          <DialogDescription>
            From Prime Systems Hub Ltd to a school, in Rwandan francs.
            {existing ? " Every change is kept in its history." : " It is numbered when you save it."}
          </DialogDescription>
        </DialogHeader>

        <form key={formKey} onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.schoolId)}>
                <FieldLabel htmlFor={`${prefix}-school`}>School</FieldLabel>
                <NativeSelect
                  id={`${prefix}-school`}
                  name="schoolId"
                  value={schoolId}
                  onChange={(event) => chooseSchool(event.target.value)}
                  aria-invalid={Boolean(errors.schoolId)}
                >
                  <option value="">Choose a school</option>
                  {schools.map((school) => (
                    <option key={school.id} value={school.id}>
                      {school.name}
                    </option>
                  ))}
                </NativeSelect>
                <FieldError errors={errorsOf("schoolId")} />
              </Field>

              <Field data-invalid={Boolean(errors.termId)}>
                <FieldLabel htmlFor={`${prefix}-term`}>
                  Term <span className="text-muted-foreground">(optional)</span>
                </FieldLabel>
                <NativeSelect
                  id={`${prefix}-term`}
                  name="termId"
                  value={termId}
                  onChange={(event) => setTermId(event.target.value)}
                  disabled={!schoolId}
                  aria-invalid={Boolean(errors.termId)}
                >
                  <option value="">Not for a particular term</option>
                  {terms.map((term) => (
                    <option key={term.id} value={term.id}>
                      {term.label}
                      {term.isCurrent ? " (current)" : ""}
                    </option>
                  ))}
                </NativeSelect>
                <FieldError errors={errorsOf("termId")} />
              </Field>

              <Field data-invalid={Boolean(errors.issuedOn)}>
                <FieldLabel htmlFor={`${prefix}-issued`}>Issue date</FieldLabel>
                <DateInput
                  id={`${prefix}-issued`}
                  name="issuedOn"
                  defaultValue={existing?.issuedOn ?? today}
                  aria-invalid={Boolean(errors.issuedOn)}
                />
                <FieldError errors={errorsOf("issuedOn")} />
              </Field>

              <Field data-invalid={Boolean(errors.dueOn)}>
                <FieldLabel htmlFor={`${prefix}-due`}>Due date</FieldLabel>
                <DateInput
                  id={`${prefix}-due`}
                  name="dueOn"
                  defaultValue={existing?.dueOn ?? addDays(today, PAYMENT_DAYS)}
                  aria-invalid={Boolean(errors.dueOn)}
                />
                <FieldError errors={errorsOf("dueOn")} />
              </Field>
            </div>

            <fieldset className="space-y-3">
              <legend className="text-sm font-medium">Lines</legend>
              {errors.lines ? <FieldError errors={errorsOf("lines")} /> : null}

              <ol className="space-y-3">
                {lines.map((line, index) => {
                  const lineError = (field: string) => errors[`lines.${index}.${field}`];
                  const id = `${prefix}-line-${line.key}`;

                  return (
                    <li key={line.key} className="rounded-lg border border-border p-3">
                      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_5rem_8rem_auto] sm:items-start">
                        <Field data-invalid={Boolean(lineError("description"))}>
                          <FieldLabel htmlFor={`${id}-description`}>Line {index + 1}</FieldLabel>
                          <Input
                            id={`${id}-description`}
                            value={line.description}
                            onChange={(event) => setLine(line.key, "description", event.target.value)}
                            placeholder="Subscription, Term 1 2026-2027"
                            aria-invalid={Boolean(lineError("description"))}
                          />
                          <FieldError errors={lineError("description")?.map((message) => ({ message }))} />
                        </Field>

                        <Field data-invalid={Boolean(lineError("quantity"))}>
                          <FieldLabel htmlFor={`${id}-quantity`}>Qty</FieldLabel>
                          <Input
                            id={`${id}-quantity`}
                            inputMode="numeric"
                            value={line.quantity}
                            onChange={(event) => setLine(line.key, "quantity", event.target.value)}
                            className="tabular-nums"
                            aria-invalid={Boolean(lineError("quantity"))}
                          />
                          <FieldError errors={lineError("quantity")?.map((message) => ({ message }))} />
                        </Field>

                        <Field data-invalid={Boolean(lineError("unitPrice"))}>
                          <FieldLabel htmlFor={`${id}-price`}>Unit price (RWF)</FieldLabel>
                          <Input
                            id={`${id}-price`}
                            inputMode="numeric"
                            value={line.unitPrice}
                            onChange={(event) => setLine(line.key, "unitPrice", event.target.value)}
                            placeholder="300,000"
                            className="tabular-nums"
                            aria-invalid={Boolean(lineError("unitPrice"))}
                          />
                          <FieldError errors={lineError("unitPrice")?.map((message) => ({ message }))} />
                        </Field>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-danger-strong sm:mt-6"
                          aria-label={`Remove line ${index + 1}`}
                          disabled={lines.length === 1}
                          onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ol>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={lines.length >= MAX_INVOICE_LINES}
                  onClick={() => setLines((current) => [...current, draft()])}
                >
                  <Plus /> Add line
                </Button>
                <p className="text-sm" aria-live="polite">
                  Total <span className="font-semibold tabular-nums">{formatFrancs(total)}</span>
                </p>
              </div>
            </fieldset>

            <Field data-invalid={Boolean(errors.notes)}>
              <FieldLabel htmlFor={`${prefix}-notes`}>
                Note on the invoice <span className="text-muted-foreground">(optional)</span>
              </FieldLabel>
              <Textarea
                id={`${prefix}-notes`}
                name="notes"
                defaultValue={existing?.notes ?? ""}
                rows={2}
                maxLength={300}
                aria-invalid={Boolean(errors.notes)}
              />
              <FieldError errors={errorsOf("notes")} />
            </Field>
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : existing ? <Save /> : <Plus />}
              {existing ? "Save changes" : "Make invoice"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
