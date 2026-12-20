"use client";

import { Layers, Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  setSchoolClassificationAction,
  type SetSchoolClassificationResult,
} from "@/app/system/school-actions";
import { ClassificationFields } from "@/components/schools/classification-fields";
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
import { sectionsOf, type SchoolLevels } from "@/lib/academic-levels";
import { formatNumber, schoolClassificationLabel } from "@/lib/format";
import { SchoolSection } from "@/lib/generated/prisma/enums";
import type { ReclassifyImpact } from "@/lib/reclassify";
import { wordingFor, type Wording } from "@/lib/wording";

type Confirm = NonNullable<Extract<SetSchoolClassificationResult, { ok: false }>["confirm"]>;

const plural = (count: number, one: string, many: string) =>
  `${formatNumber(count)} ${count === 1 ? one : many}`;

/** "3 classes, 40 enrolments and 12 subjects", leaving out zeros. */
function describeDeleted(impact: ReclassifyImpact, w: Wording) {
  const parts = [
    impact.classes ? plural(impact.classes, w.class, w.classes) : null,
    impact.enrollments ? plural(impact.enrollments, "enrolment", "enrolments") : null,
    impact.assignments ? plural(impact.assignments, "teaching post", "teaching posts") : null,
    impact.subjects ? plural(impact.subjects, w.subject, w.subjects) : null,
    impact.marks ? plural(impact.marks, "mark", "marks") : null,
    impact.trades ? plural(impact.trades, "trade", "trades") : null,
  ].filter((part): part is string => part !== null);

  return parts.length < 2
    ? (parts[0] ?? "")
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/**
 * The System Monitor changes a school's classification: General Education or
 * TVET, and the sections a General Education school runs.
 *
 * Classes and subjects at levels the new classification does not offer are
 * deleted, with every enrolment and teaching post of them. The
 * server says what that would be before doing it; the dialog shows the counts
 * and asks for the school's name, and the server acts only on those same
 * counts (lib/reclassify.ts).
 */
export function SchoolClassificationDialog({
  schoolId,
  schoolName,
  classification,
}: {
  schoolId: string;
  schoolName: string;
  classification: SchoolLevels;
}) {
  const router = useRouter();
  const nameId = useId();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [typedName, setTypedName] = useState("");

  const sections = sectionsOf(classification);
  // The words of the school as it is now: what is deleted is its own.
  const w = wordingFor(classification);
  const nameMatches =
    confirm !== null &&
    typedName.trim().toLowerCase() === confirm.schoolName.trim().toLowerCase();

  function reset() {
    setErrors({});
    setFormError(null);
    setConfirm(null);
    setTypedName("");
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    formData.set("schoolId", schoolId);

    if (confirm) {
      formData.set("confirmName", typedName);
      formData.set("confirmedImpact", confirm.impactKey);
    }

    startTransition(async () => {
      const result = await setSchoolClassificationAction(formData);

      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});

        if (result.confirm) {
          // The first answer is the warning itself, not an error.
          setFormError(confirm ? result.error : null);
          setConfirm(result.confirm);
        } else {
          setFormError(result.error);
        }
        return;
      }

      const deleted = describeDeleted(result.deleted, w);
      toast.success(
        deleted
          ? `${result.schoolName} reclassified. Deleted ${deleted}.`
          : `${result.schoolName} reclassified.`,
        { duration: deleted ? 10_000 : undefined },
      );
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) reset();
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <Layers />
        Classification
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Classification of {schoolName}</DialogTitle>
          <DialogDescription>
            Now {schoolClassificationLabel(classification)}. {w.Classes} and
            {" "}{w.subjects} at {w.levels} the new classification does not offer are
            deleted; you are shown what before anything happens.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={onSubmit}
          // A different choice deletes something different: ask again.
          onChange={(event) => {
            if ((event.target as HTMLElement).id !== nameId && confirm) {
              setConfirm(null);
              setTypedName("");
            }
          }}
          noValidate
        >
          <FieldGroup>
            {formError ? (
              <Callout tone="danger" role="alert">
                {formError}
              </Callout>
            ) : null}

            <ClassificationFields
              errors={errors}
              // Still enabled while confirming: disabled fields are not
              // submitted, and the confirmation must carry the same choice.
              disabled={pending}
              defaults={{
                category: classification.category,
                hasNursery: sections.includes(SchoolSection.NURSERY),
                hasPrimary: sections.includes(SchoolSection.PRIMARY),
                hasSecondary: sections.includes(SchoolSection.SECONDARY),
              }}
            />

            {confirm ? (
              <div
                role="alert"
                className="space-y-3 rounded-lg border border-danger/40 bg-danger-soft px-3 py-3 text-sm"
              >
                <p className="font-semibold text-danger-strong">
                  This change permanently deletes:
                </p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {confirm.impact.classes ? (
                    <li>{plural(confirm.impact.classes, w.class, w.classes)} at {w.levels} it does not offer</li>
                  ) : null}
                  {confirm.impact.enrollments ? (
                    <li>
                      {plural(confirm.impact.enrollments, "enrolment", "enrolments")} in those {w.classes},
                      current and past
                    </li>
                  ) : null}
                  {confirm.impact.assignments ? (
                    <li>
                      {plural(confirm.impact.assignments, "teaching post", "teaching posts")} for those
                      {" "}{w.classes} or {w.subjects}
                    </li>
                  ) : null}
                  {confirm.impact.subjects ? (
                    <li>{plural(confirm.impact.subjects, w.subject, w.subjects)} of those {w.levels}</li>
                  ) : null}
                  {confirm.impact.marks ? (
                    <li>
                      {plural(confirm.impact.marks, "student's mark", "students' marks")} in those
                      {" "}{w.classes} or {w.subjects}, with their tests
                    </li>
                  ) : null}
                  {confirm.impact.trades ? (
                    <li>{plural(confirm.impact.trades, "trade", "trades")}: only TVET levels have trades</li>
                  ) : null}
                </ul>
                <p>
                  Students are kept and show as Not enrolled; their discipline
                  records and permissions are kept. This cannot be undone.
                </p>
                <Field>
                  <FieldLabel htmlFor={nameId}>
                    Type <span className="font-semibold">{confirm.schoolName}</span> to confirm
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
            ) : null}
          </FieldGroup>

          <DialogFooter className="mt-6">
            {confirm ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  setConfirm(null);
                  setTypedName("");
                  setFormError(null);
                }}
              >
                Back
              </Button>
            ) : (
              <DialogClose render={<Button type="button" variant="outline" />}>
                Cancel
              </DialogClose>
            )}
            {confirm ? (
              <Button type="submit" variant="destructive" disabled={pending || !nameMatches}>
                {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
                Delete and change
              </Button>
            ) : (
              <Button type="submit" disabled={pending}>
                {pending ? <Loader2 className="animate-spin" /> : <Layers />}
                Save
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
