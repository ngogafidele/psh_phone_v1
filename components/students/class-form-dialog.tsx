"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  createClassAction,
  updateClassAction,
  type ActionResult,
} from "@/app/schools/[schoolId]/(workspace)/students/actions";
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { createClassSchema } from "@/lib/schemas/students";
import type { Wording } from "@/lib/wording";

export type AcademicYearOption = { id: string; name: string };
export type ClassTradeOption = { id: string; name: string };

const GENERAL_WORDS = {
  Class: "Class",
  class: "class",
  Level: "Level",
  level: "level",
  aLevel: "a level",
} satisfies Partial<Wording>;

type ClassFormDialogProps = {
  schoolId: string;
  levels: string[];
  academicYears: AcademicYearOption[];
  /** Present when editing; absent when creating. */
  existing?: {
    id: string;
    name: string;
    level: string;
    capacity: number;
    academicYearId: string;
    /** A TVET level's trade (2026-12-09). */
    trade?: { id: string; name: string } | null;
  };
  /**
   * A TVET school's trades that are on; given only to a TVET school, whose
   * form then offers an optional trade.
   */
  trades?: ClassTradeOption[];
  /** The school's words (a TVET school's class is a "level"). */
  wording?: Pick<Wording, "Class" | "class" | "Level" | "level" | "aLevel">;
  trigger: React.ReactNode;
};

/**
 * Create or edit a physical class.
 *
 * Validation runs here for immediate feedback and again in the Server Action,
 * which is the actual control — this copy can be bypassed, that one cannot.
 */
export function ClassFormDialog({
  schoolId,
  levels,
  academicYears,
  existing,
  trades,
  wording = GENERAL_WORDS,
  trigger,
}: ClassFormDialogProps) {
  const w = wording;
  // A trade switched off since it was chosen stays choosable.
  const offTrade =
    existing?.trade && trades && !trades.some((trade) => trade.id === existing.trade!.id)
      ? existing.trade
      : null;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const editing = Boolean(existing);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setErrors({});

    const formData = new FormData(event.currentTarget);
    const parsed = createClassSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      let result: ActionResult;

      if (existing) {
        formData.set("classId", existing.id);
        result = await updateClassAction(schoolId, formData);
      } else {
        result = await createClassAction(schoolId, formData);
      }

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(editing ? `${w.Class} updated.` : `${w.Class} created.`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger as React.ReactElement} />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${w.class}` : `Create ${w.class}`}</DialogTitle>
          <DialogDescription>
            {editing
              ? `Update this ${w.class}'s details.`
              : `Add a physical ${w.class} for this academic year.`}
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
              <FieldLabel htmlFor="name">{w.Class} name</FieldLabel>
              <Input
                id="name"
                name="name"
                defaultValue={existing?.name}
                placeholder={trades ? "Level 4 SWD A" : "Senior 6 A"}
                aria-invalid={Boolean(errors.name)}
                autoFocus
              />
              <FieldError errors={errors.name?.map((message) => ({ message }))} />
            </Field>

            <Field data-invalid={Boolean(errors.level)}>
              <FieldLabel htmlFor="level">{w.Level}</FieldLabel>
              <NativeSelect
                id="level"
                name="level"
                defaultValue={existing?.level ?? ""}
                aria-invalid={Boolean(errors.level)}
              >
                <option value="" disabled>
                  Choose {w.aLevel}
                </option>
                {levels.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </NativeSelect>
              <FieldError errors={errors.level?.map((message) => ({ message }))} />
            </Field>

            {trades ? (
              <Field data-invalid={Boolean(errors.tradeId)}>
                <FieldLabel htmlFor="tradeId">
                  Trade <span className="text-muted-foreground">(optional)</span>
                </FieldLabel>
                <NativeSelect
                  id="tradeId"
                  name="tradeId"
                  defaultValue={existing?.trade?.id ?? ""}
                  aria-invalid={Boolean(errors.tradeId)}
                >
                  <option value="">No trade</option>
                  {offTrade ? <option value={offTrade.id}>{offTrade.name} (switched off)</option> : null}
                  {trades.map((trade) => (
                    <option key={trade.id} value={trade.id}>
                      {trade.name}
                    </option>
                  ))}
                </NativeSelect>
                <FieldDescription>
                  {trades.length === 0 && !offTrade
                    ? "No trades yet. They are added under Studies."
                    : "It takes its trade's modules and those every trade shares."}
                </FieldDescription>
                <FieldError errors={errors.tradeId?.map((message) => ({ message }))} />
              </Field>
            ) : null}

            <Field data-invalid={Boolean(errors.academicYearId)}>
              <FieldLabel htmlFor="academicYearId">Academic year</FieldLabel>
              <NativeSelect
                id="academicYearId"
                name="academicYearId"
                defaultValue={existing?.academicYearId ?? academicYears[0]?.id}
                aria-invalid={Boolean(errors.academicYearId)}
              >
                {academicYears.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}
                  </option>
                ))}
              </NativeSelect>
              <FieldError
                errors={errors.academicYearId?.map((message) => ({ message }))}
              />
            </Field>

            <Field data-invalid={Boolean(errors.capacity)}>
              <FieldLabel htmlFor="capacity">Capacity</FieldLabel>
              <Input
                id="capacity"
                name="capacity"
                type="number"
                min={1}
                max={300}
                defaultValue={existing?.capacity ?? 40}
                aria-invalid={Boolean(errors.capacity)}
              />
              <FieldError
                errors={errors.capacity?.map((message) => ({ message }))}
              />
            </Field>
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Plus />}
              {editing ? "Save changes" : `Create ${w.class}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
