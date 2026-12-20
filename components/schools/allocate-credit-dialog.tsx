"use client";

import { HandCoins, MinusCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { allocateCreditAction, reduceCreditAction } from "@/app/system/sms-actions";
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
import { Textarea } from "@/components/ui/textarea";
import { creditAllocationSchema, creditReductionSchema } from "@/lib/schemas/messaging";

export type AllocatableSchool = { id: string; name: string; balance: number };

type Mode = "allocate" | "reduce";

const COPY = {
  allocate: {
    trigger: "Allocate SMS",
    title: "Allocate SMS to a school",
    description:
      "Added to the school's wallet straight away, without a request. The school sees it in its request history.",
    quantityLabel: "Number of SMS",
    noteLabel: "Note to the school",
    submit: "Allocate",
    Icon: HandCoins,
  },
  reduce: {
    trigger: "Reduce SMS",
    title: "Reduce a school's SMS",
    description:
      "Takes unused SMS out of the school's wallet straight away. SMS already sent, or sending, cannot be taken back. The school sees it, with your reason, in its request history.",
    quantityLabel: "Number of SMS to take back",
    noteLabel: "Reason, shown to the school",
    submit: "Reduce",
    Icon: MinusCircle,
  },
} as const;

/**
 * The System Monitor adjusts a school's wallet without waiting to be asked:
 * tops it up, or takes unused SMS back. The chosen school's current balance
 * is shown so the amount is picked knowing what they already have.
 */
export function AllocateCreditDialog({
  schools,
  mode = "allocate",
}: {
  schools: AllocatableSchool[];
  mode?: Mode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [schoolId, setSchoolId] = useState("");
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  /** The amount as typed, for the "wallet becomes" line (SM-04). */
  const [quantity, setQuantity] = useState("");

  const copy = COPY[mode];
  const reducing = mode === "reduce";
  const selected = schools.find((school) => school.id === schoolId);
  const amount = Number(quantity);
  const validAmount = Number.isInteger(amount) && amount > 0;
  const after =
    selected && validAmount ? selected.balance + (reducing ? -amount : amount) : null;
  const id = (field: string) => `${mode}-${field}`;

  function reset() {
    setErrors({});
    setFormError(null);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    reset();

    const formData = new FormData(event.currentTarget);
    const schema = reducing ? creditReductionSchema : creditAllocationSchema;
    const parsed = schema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    if (reducing && selected && parsed.data.quantity > selected.balance) {
      // A convenience only: the server re-checks under the wallet lock.
      setErrors({
        quantity: [
          selected.balance <= 0
            ? "This school's wallet is empty."
            : `At most ${selected.balance.toLocaleString("en-GB")} — that is all that is unused.`,
        ],
      });
      return;
    }

    startTransition(async () => {
      if (reducing) {
        const result = await reduceCreditAction(formData);

        if (!result.ok) {
          setFormError(result.error);
          setErrors(result.fieldErrors ?? {});
          return;
        }

        toast.success(
          `${result.removed.toLocaleString("en-GB")} SMS taken from ${result.schoolName}'s wallet. ${result.balanceAfter.toLocaleString("en-GB")} left.`,
        );
      } else {
        const result = await allocateCreditAction(formData);

        if (!result.ok) {
          setFormError(result.error);
          setErrors(result.fieldErrors ?? {});
          return;
        }

        toast.success(
          `${result.granted.toLocaleString("en-GB")} SMS added to ${result.schoolName}'s wallet.`,
        );
      }

      setOpen(false);
      setSchoolId("");
      setQuantity("");
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        if (!next) reset();
      }}
    >
      {/* Reduce looks like what it is: taking SMS away (SM-04). */}
      <DialogTrigger render={<Button variant={reducing ? "destructive" : "outline"} size="sm" />}>
        <copy.Icon />
        {copy.trigger}
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>

        {formError ? (
          <Callout tone="danger" role="alert">
            {formError}
          </Callout>
        ) : null}

        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <Field data-invalid={Boolean(errors.schoolId)}>
              <FieldLabel htmlFor={id("school")}>School</FieldLabel>
              <NativeSelect
                id={id("school")}
                name="schoolId"
                value={schoolId}
                onChange={(event) => setSchoolId(event.target.value)}
                aria-invalid={Boolean(errors.schoolId)}
              >
                <option value="" disabled>
                  Choose a school
                </option>
                {schools.map((school) => (
                  <option key={school.id} value={school.id}>
                    {school.name}
                  </option>
                ))}
              </NativeSelect>
              {selected ? (
                <FieldDescription>
                  {selected.balance.toLocaleString("en-GB")} SMS in their wallet now.
                </FieldDescription>
              ) : null}
              <FieldError errors={errors.schoolId?.map((message) => ({ message }))} />
            </Field>

            <Field data-invalid={Boolean(errors.quantity)}>
              <FieldLabel htmlFor={id("quantity")}>{copy.quantityLabel}</FieldLabel>
              <Input
                id={id("quantity")}
                name="quantity"
                type="number"
                inputMode="numeric"
                min={1}
                max={reducing && selected ? Math.max(selected.balance, 1) : undefined}
                step={1}
                placeholder={reducing ? "100" : "500"}
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                aria-invalid={Boolean(errors.quantity)}
                aria-describedby={id("after")}
              />
              <FieldDescription id={id("after")} aria-live="polite">
                {after === null
                  ? selected
                    ? "Enter the number of SMS."
                    : "Choose a school first."
                  : after < 0
                    ? `More than the ${selected!.balance.toLocaleString("en-GB")} unused SMS.`
                    : `Wallet becomes ${after.toLocaleString("en-GB")} SMS.`}
              </FieldDescription>
              <FieldError errors={errors.quantity?.map((message) => ({ message }))} />
            </Field>

            <Field data-invalid={Boolean(errors.note)}>
              <FieldLabel htmlFor={id("note")}>
                {copy.noteLabel}{" "}
                {reducing ? null : <span className="text-muted-foreground">(optional)</span>}
              </FieldLabel>
              <Textarea
                id={id("note")}
                name="note"
                rows={3}
                aria-invalid={Boolean(errors.note)}
              />
              <FieldError errors={errors.note?.map((message) => ({ message }))} />
            </Field>
          </FieldGroup>

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
              Cancel
            </DialogClose>
            <Button
              type="submit"
              variant={reducing ? "destructive-solid" : "default"}
              pending={pending}
              pendingLabel={reducing ? "Reducing…" : "Allocating…"}
            >
              <copy.Icon />
              {validAmount
                ? `${copy.submit}${reducing ? " by" : ""} ${amount.toLocaleString("en-GB")} SMS`
                : copy.submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
