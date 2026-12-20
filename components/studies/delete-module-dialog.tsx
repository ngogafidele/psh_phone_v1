"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  deleteModuleAction,
  type DeleteModuleResult,
} from "@/app/schools/[schoolId]/(workspace)/studies/actions";
import { Callout } from "@/components/shared/callout";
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
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatNumber } from "@/lib/format";

type DeleteConfirm = NonNullable<Extract<DeleteModuleResult, { ok: false }>["confirm"]>;

const plural = (count: number, one: string, many: string) =>
  `${formatNumber(count)} ${count === 1 ? one : many}`;

/**
 * Deletes a TVET module that has no marks (2026-12-16). Opening it asks the
 * server: a module with marks is refused there and then (switch it off
 * instead); otherwise the dialog shows what would go and asks for the
 * module's name, and the server deletes only on those same counts
 * (lib/module-delete.ts).
 */
export function DeleteModuleDialog({
  schoolId,
  subjectId,
  moduleName,
}: {
  schoolId: string;
  subjectId: string;
  moduleName: string;
}) {
  const router = useRouter();
  const nameId = useId();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<DeleteConfirm | null>(null);
  const [typedName, setTypedName] = useState("");

  const nameMatches =
    confirm !== null && typedName.trim().toLowerCase() === confirm.moduleName.trim().toLowerCase();

  /** Asks the server; with no confirmation it answers with the counts. */
  function ask(withConfirmation: boolean) {
    const formData = new FormData();
    formData.set("subjectId", subjectId);
    if (withConfirmation && confirm) {
      formData.set("confirmName", typedName);
      formData.set("confirmedImpact", confirm.impactKey);
    }

    startTransition(async () => {
      const result = await deleteModuleAction(schoolId, formData);

      if (!result.ok) {
        if (result.confirm) {
          // The first answer is the warning itself, not an error.
          setFormError(withConfirmation ? result.error : null);
          setConfirm(result.confirm);
        } else {
          // Refused (it has marks, or is not this school's): nothing to confirm.
          setFormError(result.error);
          setConfirm(null);
        }
        return;
      }

      toast.success(`${result.moduleName} deleted.`);
      setOpen(false);
      router.refresh();
    });
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setFormError(null);
      setConfirm(null);
      setTypedName("");
      ask(false);
    }
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!nameMatches) return;
    setFormError(null);
    ask(true);
  }

  const impact = confirm?.impact;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="outline" size="sm" aria-label={`Delete ${moduleName}`} />}>
        <Trash2 />
        Delete
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {moduleName}</DialogTitle>
          <DialogDescription>
            Only a module with no marks can be deleted, and it cannot be undone.
            To keep a module, switch it off instead.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            {!confirm ? (
              pending ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Checking what would be deleted…
                </p>
              ) : null
            ) : (
              <div
                role="alert"
                className="space-y-3 rounded-lg border border-danger/40 bg-danger-soft px-3 py-3 text-sm"
              >
                <p className="font-semibold text-danger-strong">This permanently deletes:</p>
                <ul className="list-disc space-y-0.5 pl-5">
                  <li>The module {confirm.moduleName}</li>
                  {impact!.sheets ? (
                    <li>
                      {plural(impact!.sheets, "empty mark sheet", "empty mark sheets")}
                      {impact!.tests ? `, with ${plural(impact!.tests, "test", "tests")}` : ""}
                    </li>
                  ) : null}
                  {impact!.assignments ? (
                    <li>
                      {plural(impact!.assignments, "teaching post", "teaching posts")} for this module, current and past
                    </li>
                  ) : null}
                  {impact!.lessons ? (
                    <li>{plural(impact!.lessons, "timetable lesson", "timetable lessons")} of this module</li>
                  ) : null}
                </ul>
                <Field>
                  <FieldLabel htmlFor={nameId}>
                    Type <span className="font-semibold">{confirm.moduleName}</span> to confirm
                  </FieldLabel>
                  <Input
                    id={nameId}
                    value={typedName}
                    onChange={(event) => setTypedName(event.target.value)}
                    autoComplete="off"
                    disabled={pending}
                  />
                </Field>
              </div>
            )}
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            {confirm ? (
              <Button type="submit" variant="destructive" disabled={pending || !nameMatches}>
                {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
                Delete module
              </Button>
            ) : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
