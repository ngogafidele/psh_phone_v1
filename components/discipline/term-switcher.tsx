"use client";

import { CalendarRange, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { setCurrentTermAction } from "@/app/schools/[schoolId]/(workspace)/discipline/actions";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/shared/callout";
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
import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";

export type TermOption = { id: string; name: string; isCurrent: boolean };

/**
 * Moves the school on to another term.
 *
 * Nothing is deleted or reset: scores are derived per term, so the new term
 * simply has no records yet and everyone starts on a full 40, while the
 * previous term's history stays exactly where it was.
 */
export function TermSwitcher({
  schoolId,
  terms,
  currentTermName,
}: {
  schoolId: string;
  terms: TermOption[];
  currentTermName: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (terms.length < 2) {
    return null;
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      const result = await setCurrentTermAction(schoolId, formData);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      toast.success("Current term changed. Previous records are untouched.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline">
            <CalendarRange /> Change term
          </Button>
        }
      />

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change the current term</DialogTitle>
          <DialogDescription>
            {currentTermName
              ? `This school is currently on ${currentTermName}.`
              : "No term is currently set."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {error ? (
              <Callout tone="danger" role="alert">
                {error}
              </Callout>
            ) : null}

            <Field>
              <FieldLabel htmlFor="termId">Term</FieldLabel>
              <NativeSelect
                id="termId"
                name="termId"
                defaultValue={terms.find((term) => term.isCurrent)?.id ?? ""}
              >
                {terms.map((term) => (
                  <option key={term.id} value={term.id}>
                    {term.name}
                    {term.isCurrent ? " (current)" : ""}
                  </option>
                ))}
              </NativeSelect>
              <FieldDescription>
                Discipline scores are derived per term, so everyone starts the
                new term on {DISCIPLINE_STARTING_POINTS}. No existing record is
                changed or removed.
              </FieldDescription>
            </Field>
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <CalendarRange />}
              Change term
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
