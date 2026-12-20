"use client";

import { Ban, Loader2, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  createTradeAction,
  deleteTradeAction,
  toggleTradeAction,
  updateTradeAction,
  type DeleteTradeResult,
  type TradeActionResult,
} from "@/app/schools/[schoolId]/(workspace)/studies/trade-actions";
import { formatNumber } from "@/lib/format";
import type { TradeDeleteImpact } from "@/lib/trade-delete";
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
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { tradeSchema } from "@/lib/schemas/studies";

export type TradeDialogExisting = { id: string; name: string; sector: string; code: string | null };

/**
 * Adds a trade to a TVET school, or edits one: its name, its sector and
 * RTB's trade code if known (2026-12-09).
 */
export function TradeDialog({
  schoolId,
  existing,
  trigger,
}: {
  schoolId: string;
  existing?: TradeDialogExisting;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const editing = Boolean(existing);
  const prefix = existing ? `trade-${existing.id}` : "trade-new";

  function onOpenChange(next: boolean) {
    if (next) {
      setErrors({});
      setFormError(null);
    }
    setOpen(next);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    const parsed = tradeSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      let result: TradeActionResult;

      if (existing) {
        formData.set("tradeId", existing.id);
        result = await updateTradeAction(schoolId, formData);
      } else {
        result = await createTradeAction(schoolId, formData);
      }

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(editing ? "Trade updated." : "Trade added.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={trigger as React.ReactElement} />

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${existing!.name}` : "Add a trade"}</DialogTitle>
          <DialogDescription>
            Levels and modules can then be given this trade. A level takes its
            trade&apos;s modules and the modules every trade shares.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            <Field data-invalid={Boolean(errors.name)}>
              <FieldLabel htmlFor={`${prefix}-name`}>Trade</FieldLabel>
              <Input
                id={`${prefix}-name`}
                name="name"
                defaultValue={existing?.name}
                placeholder="Software Development"
                aria-invalid={Boolean(errors.name)}
                autoFocus
              />
              <FieldError errors={errors.name?.map((message) => ({ message }))} />
            </Field>

            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <Field data-invalid={Boolean(errors.sector)}>
                <FieldLabel htmlFor={`${prefix}-sector`}>Sector</FieldLabel>
                <Input
                  id={`${prefix}-sector`}
                  name="sector"
                  defaultValue={existing?.sector}
                  placeholder="ICT and Multimedia"
                  aria-invalid={Boolean(errors.sector)}
                />
                <FieldError errors={errors.sector?.map((message) => ({ message }))} />
              </Field>

              <Field data-invalid={Boolean(errors.code)}>
                <FieldLabel htmlFor={`${prefix}-code`}>
                  Code <span className="text-muted-foreground">(optional)</span>
                </FieldLabel>
                <Input
                  id={`${prefix}-code`}
                  name="code"
                  defaultValue={existing?.code ?? ""}
                  placeholder="SWD"
                  className="uppercase"
                  aria-invalid={Boolean(errors.code)}
                />
                <FieldError errors={errors.code?.map((message) => ({ message }))} />
              </Field>
            </div>
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : editing ? <Save /> : <Plus />}
              {editing ? "Save changes" : "Add trade"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Switches a trade off or back on, in one click: nothing is lost either way,
 * since levels and modules that have it keep it.
 */
export function TradeStatusToggle({
  schoolId,
  tradeId,
  tradeName,
  isActive,
}: {
  schoolId: string;
  tradeId: string;
  tradeName: string;
  isActive: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function toggle() {
    const formData = new FormData();
    formData.set("tradeId", tradeId);
    formData.set("active", String(!isActive));

    startTransition(async () => {
      const result = await toggleTradeAction(schoolId, formData);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(isActive ? `${tradeName} switched off.` : `${tradeName} is on again.`);
      router.refresh();
    });
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={toggle}
      disabled={pending}
      aria-label={isActive ? `Switch off ${tradeName}` : `Switch ${tradeName} back on`}
    >
      {pending ? <Loader2 className="animate-spin" /> : isActive ? <Ban /> : <RotateCcw />}
      {isActive ? "Switch off" : "Switch on"}
    </Button>
  );
}

type DeleteConfirm = NonNullable<Extract<DeleteTradeResult, { ok: false }>["confirm"]>;

const plural = (count: number, one: string, many: string) =>
  `${formatNumber(count)} ${count === 1 ? one : many}`;

/** "4 modules and 120 marks", leaving out zeros and the kept levels. */
function describeDeleted(impact: TradeDeleteImpact) {
  const parts = [
    impact.modules ? plural(impact.modules, "module", "modules") : null,
    impact.marks ? plural(impact.marks, "mark", "marks") : null,
    impact.reassessments ? plural(impact.reassessments, "re-assessment", "re-assessments") : null,
    impact.assignments ? plural(impact.assignments, "teaching post", "teaching posts") : null,
    impact.lessons ? plural(impact.lessons, "lesson", "lessons") : null,
  ].filter((part): part is string => part !== null);

  return parts.length < 2
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * Deletes a trade for good (2026-12-11), with its own modules and everything
 * on them. Opening it asks the server what would go; the dialog shows the
 * counts and asks for the trade's name, and the server deletes only on those
 * same counts (lib/trade-delete.ts).
 */
export function DeleteTradeDialog({
  schoolId,
  tradeId,
  tradeName,
}: {
  schoolId: string;
  tradeId: string;
  tradeName: string;
}) {
  const router = useRouter();
  const nameId = useId();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<DeleteConfirm | null>(null);
  const [typedName, setTypedName] = useState("");

  const nameMatches =
    confirm !== null && typedName.trim().toLowerCase() === confirm.tradeName.trim().toLowerCase();

  /** Asks the server; with no confirmation it answers with the counts. */
  function ask(withConfirmation: boolean) {
    const formData = new FormData();
    formData.set("tradeId", tradeId);
    if (withConfirmation && confirm) {
      formData.set("confirmName", typedName);
      formData.set("confirmedImpact", confirm.impactKey);
    }

    startTransition(async () => {
      const result = await deleteTradeAction(schoolId, formData);

      if (!result.ok) {
        if (result.confirm) {
          // The first answer is the warning itself, not an error.
          setFormError(withConfirmation ? result.error : null);
          setConfirm(result.confirm);
        } else {
          setFormError(result.error);
        }
        return;
      }

      const deleted = describeDeleted(result.deleted);
      toast.success(
        deleted ? `${result.tradeName} deleted, with ${deleted}.` : `${result.tradeName} deleted.`,
        { duration: deleted ? 10_000 : undefined },
      );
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
      <DialogTrigger
        render={<Button variant="outline" size="sm" aria-label={`Delete ${tradeName}`} />}
      >
        <Trash2 />
        Delete
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {tradeName}</DialogTitle>
          <DialogDescription>
            Deleting a trade cannot be undone. To keep its modules and marks,
            switch it off instead.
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
                  <li>The trade {confirm.tradeName}</li>
                  {impact!.modules ? (
                    <li>{plural(impact!.modules, "module", "modules")} of this trade, at every level</li>
                  ) : null}
                  {impact!.marks ? (
                    <li>
                      {plural(impact!.marks, "learner's mark", "learners' marks")} on those modules,
                      with their tests, in every year
                    </li>
                  ) : null}
                  {impact!.reassessments ? (
                    <li>{plural(impact!.reassessments, "re-assessment", "re-assessments")} of those modules</li>
                  ) : null}
                  {impact!.assignments ? (
                    <li>
                      {plural(impact!.assignments, "teaching post", "teaching posts")} for those modules,
                      or for this trade in shared modules, current and past
                    </li>
                  ) : null}
                  {impact!.lessons ? (
                    <li>{plural(impact!.lessons, "timetable lesson", "timetable lessons")} of those modules</li>
                  ) : null}
                </ul>
                <p>
                  {impact!.levels
                    ? `${plural(impact!.levels, "level", "levels")} with this trade ${impact!.levels === 1 ? "is" : "are"} kept, with ${impact!.levels === 1 ? "its" : "their"} learners, and no longer ${impact!.levels === 1 ? "has" : "have"} a trade. `
                    : null}
                  Modules every trade shares are kept.
                </p>
                <Field>
                  <FieldLabel htmlFor={nameId}>
                    Type <span className="font-semibold">{confirm.tradeName}</span> to confirm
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
            <Button type="submit" variant="destructive" disabled={pending || !nameMatches}>
              {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
              Delete trade
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
