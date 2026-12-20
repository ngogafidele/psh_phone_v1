"use client";

import { Loader2, Plus, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  createSubjectAction,
  updateSubjectAction,
  type ActionResult,
} from "@/app/schools/[schoolId]/(workspace)/studies/actions";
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { ModuleKind } from "@/lib/generated/prisma/enums";
import { MODULE_KINDS, MODULE_KIND_LABEL, moduleWeight, TRADE_TEACHER_FIELD } from "@/lib/modules";
import { moduleSchema } from "@/lib/schemas/studies";
import type { SubjectTeacherOption } from "@/components/studies/subject-dialog";

export type ModuleDialogExisting = {
  id: string;
  name: string;
  code: string | null;
  kind: ModuleKind | null;
  trade: { id: string; name: string } | null;
  credits: number | null;
  periodsPerWeek: number | null;
  teacher: { id: string; name: string } | null;
  tradeTeachers: { trade: TradeOption; teacher: { id: string; name: string } }[];
};

export type TradeOption = { id: string; name: string };

/**
 * Adds a module to one RTQF level of a TVET school, or edits one (2026-12-09):
 * its code and title, its kind, its trade (none for a complementary module,
 * which every trade at the level takes), its RTB credits, whose weight is
 * credits x 10, and, as for any subject, periods a week and a teacher. A
 * module every trade takes may also have a teacher of its own in each trade
 * (2026-12-15); the others keep the module's teacher.
 */
export function ModuleDialog({
  schoolId,
  level,
  existing,
  trades,
  teachers,
  yearName,
  trigger,
}: {
  schoolId: string;
  level: string;
  existing?: ModuleDialogExisting;
  /** Trades that are on, by name. */
  trades: TradeOption[];
  teachers: SubjectTeacherOption[];
  yearName: string | null;
  trigger: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [kind, setKind] = useState<string>(existing?.kind ?? "");
  const [tradeId, setTradeId] = useState<string>(existing?.trade?.id ?? "");
  const [credits, setCredits] = useState<string>(existing?.credits?.toString() ?? "");

  const editing = Boolean(existing);
  const prefix = existing ? `module-${existing.id}` : "module-new";
  const current = existing?.teacher ?? null;
  const formerTeacher = noLongerTeaching(current, teachers);
  const tradeTeachers = existing?.tradeTeachers ?? [];
  // A module's trade that has since been switched off stays choosable.
  const offTrade =
    existing?.trade && !trades.some((trade) => trade.id === existing.trade!.id) ? existing.trade : null;
  // Only a module every trade takes has teachers by trade. A trade switched off
  // is listed while it still has its own teacher, so they can be taken off.
  const shared = kind === "COMPLEMENTARY" || (kind !== "" && tradeId === "");
  const teacherTrades = shared
    ? [
        ...trades,
        ...tradeTeachers
          .filter((row) => !trades.some((trade) => trade.id === row.trade.id))
          .map((row) => ({ id: row.trade.id, name: `${row.trade.name} (switched off)` })),
      ]
    : [];
  const weight = /^\d+$/.test(credits.trim()) && Number(credits) > 0 ? moduleWeight(Number(credits)) : null;

  function onOpenChange(next: boolean) {
    if (next) {
      setErrors({});
      setFormError(null);
      setKind(existing?.kind ?? "");
      setTradeId(existing?.trade?.id ?? "");
      setCredits(existing?.credits?.toString() ?? "");
    }
    setOpen(next);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    const parsed = moduleSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      let result: ActionResult;

      if (existing) {
        formData.set("subjectId", existing.id);
        result = await updateSubjectAction(schoolId, formData);
      } else {
        result = await createSubjectAction(schoolId, level, formData);
      }

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(editing ? "Module updated." : `Module added to ${level}.`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={trigger as React.ReactElement} />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${existing!.name}` : `Add a module to ${level}`}</DialogTitle>
          <DialogDescription>
            {editing
              ? `A module of RTQF ${level}.`
              : `It is taught in RTQF ${level} only, to the levels of its trade, or to every level if it has none.`}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-[9rem_1fr]">
              <Field data-invalid={Boolean(errors.code)}>
                <FieldLabel htmlFor={`${prefix}-code`}>
                  Code <span className="text-muted-foreground">(optional)</span>
                </FieldLabel>
                <Input
                  id={`${prefix}-code`}
                  name="code"
                  defaultValue={existing?.code ?? ""}
                  placeholder="SWDPR301"
                  className="uppercase"
                  aria-invalid={Boolean(errors.code)}
                />
                <FieldError errors={errors.code?.map((message) => ({ message }))} />
              </Field>

              <Field data-invalid={Boolean(errors.name)}>
                <FieldLabel htmlFor={`${prefix}-name`}>Module title</FieldLabel>
                <Input
                  id={`${prefix}-name`}
                  name="name"
                  defaultValue={existing?.name}
                  placeholder="Develop a website"
                  aria-invalid={Boolean(errors.name)}
                  autoFocus
                />
                <FieldError errors={errors.name?.map((message) => ({ message }))} />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.kind)}>
                <FieldLabel htmlFor={`${prefix}-kind`}>Kind</FieldLabel>
                <NativeSelect
                  id={`${prefix}-kind`}
                  name="kind"
                  value={kind}
                  onChange={(event) => setKind(event.target.value)}
                  aria-invalid={Boolean(errors.kind)}
                >
                  <option value="" disabled>
                    Choose a kind
                  </option>
                  {MODULE_KINDS.map((value) => (
                    <option key={value} value={value}>
                      {MODULE_KIND_LABEL[value]}
                    </option>
                  ))}
                </NativeSelect>
                <FieldError errors={errors.kind?.map((message) => ({ message }))} />
              </Field>

              {kind === "COMPLEMENTARY" ? (
                <Field>
                  <FieldLabel>Trade</FieldLabel>
                  <FieldDescription>
                    Every trade in {level} takes a complementary module.
                  </FieldDescription>
                </Field>
              ) : (
                <Field data-invalid={Boolean(errors.tradeId)}>
                  <FieldLabel htmlFor={`${prefix}-trade`}>
                    Trade <span className="text-muted-foreground">(optional)</span>
                  </FieldLabel>
                  <NativeSelect
                    id={`${prefix}-trade`}
                    name="tradeId"
                    value={tradeId}
                    onChange={(event) => setTradeId(event.target.value)}
                    aria-invalid={Boolean(errors.tradeId)}
                  >
                    <option value="">Every trade</option>
                    {offTrade ? <option value={offTrade.id}>{offTrade.name} (switched off)</option> : null}
                    {trades.map((trade) => (
                      <option key={trade.id} value={trade.id}>
                        {trade.name}
                      </option>
                    ))}
                  </NativeSelect>
                  <FieldError errors={errors.tradeId?.map((message) => ({ message }))} />
                </Field>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={Boolean(errors.credits)}>
                <FieldLabel htmlFor={`${prefix}-credits`}>Credits</FieldLabel>
                <Input
                  id={`${prefix}-credits`}
                  name="credits"
                  inputMode="numeric"
                  value={credits}
                  onChange={(event) => setCredits(event.target.value)}
                  placeholder="10"
                  className="w-32 tabular-nums"
                  aria-invalid={Boolean(errors.credits)}
                />
                <FieldDescription>
                  {weight === null
                    ? "Its weight is the credits times 10."
                    : `Weight ${weight}: each assessment is out of ${weight}.`}
                </FieldDescription>
                <FieldError errors={errors.credits?.map((message) => ({ message }))} />
              </Field>

              <Field data-invalid={Boolean(errors.periodsPerWeek)}>
                <FieldLabel htmlFor={`${prefix}-periodsPerWeek`}>
                  Periods a week <span className="text-muted-foreground">(optional)</span>
                </FieldLabel>
                <Input
                  id={`${prefix}-periodsPerWeek`}
                  name="periodsPerWeek"
                  inputMode="numeric"
                  defaultValue={existing?.periodsPerWeek ?? ""}
                  placeholder="6"
                  className="w-32 tabular-nums"
                  aria-invalid={Boolean(errors.periodsPerWeek)}
                />
                <FieldDescription>For the Timetable.</FieldDescription>
                <FieldError errors={errors.periodsPerWeek?.map((message) => ({ message }))} />
              </Field>
            </div>

            {yearName ? (
              <Field data-invalid={Boolean(errors.teacherId)}>
                <FieldLabel htmlFor={`${prefix}-teacher`}>
                  {teacherTrades.length > 0 ? "Teacher for every trade" : "Teacher"}{" "}
                  <span className="text-muted-foreground">(optional)</span>
                </FieldLabel>
                <NativeSelect
                  id={`${prefix}-teacher`}
                  name="teacherId"
                  defaultValue={current?.id ?? ""}
                  aria-invalid={Boolean(errors.teacherId)}
                >
                  <option value="">No teacher yet</option>
                  <TeacherOptions teachers={teachers} former={formerTeacher} />
                </NativeSelect>
                <FieldDescription>
                  {teachers.length === 0 && !formerTeacher
                    ? "No teaching staff yet. Add them under Staff, then choose one here."
                    : teacherTrades.length > 0
                      ? `Teaches it in ${level} in ${yearName}, except in a trade with its own teacher below.`
                      : `Teaches it in ${level} in ${yearName}.`}
                </FieldDescription>
                <FieldError errors={errors.teacherId?.map((message) => ({ message }))} />
              </Field>
            ) : (
              <FieldDescription>A teacher can be chosen once the school has an academic year.</FieldDescription>
            )}

            {yearName && teacherTrades.length > 0 && (teachers.length > 0 || tradeTeachers.length > 0) ? (
              <FieldSet>
                <FieldLegend variant="label">
                  A teacher for each trade <span className="text-muted-foreground">(optional)</span>
                </FieldLegend>
                <FieldDescription>
                  Only that teacher then teaches this module and enters its marks in the trade&apos;s levels.
                  Someone with a teaching post for it in a level still can.
                </FieldDescription>
                <div className="space-y-3">
                  {teacherTrades.map((trade) => {
                    const field = `${TRADE_TEACHER_FIELD}${trade.id}`;
                    const own = tradeTeachers.find((row) => row.trade.id === trade.id)?.teacher ?? null;

                    return (
                      <Field key={trade.id} data-invalid={Boolean(errors[field])}>
                        <div className="grid items-center gap-1.5 sm:grid-cols-2 sm:gap-4">
                          <FieldLabel htmlFor={`${prefix}-teacher-${trade.id}`} className="font-normal">
                            {trade.name}
                          </FieldLabel>
                          <NativeSelect
                            id={`${prefix}-teacher-${trade.id}`}
                            name={field}
                            defaultValue={own?.id ?? ""}
                            aria-invalid={Boolean(errors[field])}
                          >
                            <option value="">No teacher of its own</option>
                            <TeacherOptions teachers={teachers} former={noLongerTeaching(own, teachers)} />
                          </NativeSelect>
                        </div>
                        <FieldError errors={errors[field]?.map((message) => ({ message }))} />
                      </Field>
                    );
                  })}
                </div>
              </FieldSet>
            ) : null}
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : editing ? <Save /> : <Plus />}
              {editing ? "Save changes" : "Add module"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A chosen teacher who can no longer be chosen afresh, so an edit can keep them. */
function noLongerTeaching(teacher: { id: string; name: string } | null, teachers: SubjectTeacherOption[]) {
  return teacher && !teachers.some((option) => option.id === teacher.id) ? teacher : null;
}

function TeacherOptions({
  teachers,
  former,
}: {
  teachers: SubjectTeacherOption[];
  former: { id: string; name: string } | null;
}) {
  return (
    <>
      {former ? <option value={former.id}>{former.name} (no longer teaching)</option> : null}
      {teachers.map((teacher) => (
        <option key={teacher.id} value={teacher.id}>
          {teacher.name} · {teacher.position}
        </option>
      ))}
    </>
  );
}
