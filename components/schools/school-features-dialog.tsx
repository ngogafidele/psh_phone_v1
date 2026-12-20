"use client";

import { Loader2, SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { setSchoolFeaturesAction } from "@/app/system/school-actions";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/shared/callout";
import { Checkbox } from "@/components/ui/checkbox";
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
import { FEATURES, type FeatureKey } from "@/lib/features";
import { cn } from "@/lib/utils";

/**
 * The System Monitor switches a school's features on or off.
 *
 * Off hides a feature from the school's dashboard and sidebar, the monitor's
 * included, and refuses it to the school's users; nothing is deleted. Students is always on. Features not
 * built yet can be switched off ahead of time, so a school that did not sign up
 * for one never sees it appear.
 */
export function SchoolFeaturesDialog({
  schoolId,
  schoolName,
  switchedOff,
}: {
  schoolId: string;
  schoolName: string;
  switchedOff: FeatureKey[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [off, setOff] = useState<FeatureKey[]>(switchedOff);
  const [formError, setFormError] = useState<string | null>(null);

  function toggle(key: FeatureKey, on: boolean) {
    setOff((current) =>
      on ? current.filter((candidate) => candidate !== key) : [...current, key],
    );
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const formData = new FormData();
    formData.set("schoolId", schoolId);
    off.forEach((key) => formData.append("off", key));

    startTransition(async () => {
      const result = await setSchoolFeaturesAction(formData);

      if (!result.ok) {
        setFormError(result.error);
        return;
      }

      toast.success(
        result.changed === 0
          ? `No changes for ${result.schoolName}.`
          : `Features updated for ${result.schoolName}.`,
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
        // Every opening starts from what is saved, not a cancelled edit.
        if (next) {
          setOff(switchedOff);
          setFormError(null);
        }
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <SlidersHorizontal />
        Features
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Features for {schoolName}</DialogTitle>
          <DialogDescription>
            A feature switched off is hidden from the school&apos;s dashboard and
            sidebar, for you as well, and refused to its administrators and
            staff. Nothing is deleted: switch it back on and everything is there
            again.
          </DialogDescription>
        </DialogHeader>

        {formError ? (
          <Callout tone="danger" role="alert">
            {formError}
          </Callout>
        ) : null}

        <form onSubmit={onSubmit} noValidate>
          <ul className="divide-y divide-border rounded-lg ring-1 ring-border">
            {FEATURES.map((feature) => {
              const on = feature.alwaysOn || !off.includes(feature.key);
              const id = `feature-${schoolId}-${feature.key}`;

              return (
                <li key={feature.key}>
                  <label
                    htmlFor={id}
                    className={cn(
                      "flex items-start gap-3 px-3 py-2.5",
                      feature.alwaysOn ? "cursor-default" : "cursor-pointer",
                    )}
                  >
                    <Checkbox
                      id={id}
                      className="mt-0.5"
                      checked={on}
                      disabled={feature.alwaysOn || pending}
                      onCheckedChange={(checked) => toggle(feature.key, checked === true)}
                    />
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-md",
                        on ? feature.accent.icon : "bg-secondary text-muted-foreground",
                      )}
                    >
                      <feature.Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "block text-sm font-medium",
                          !on && "text-muted-foreground",
                        )}
                      >
                        {feature.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {feature.alwaysOn
                          ? "Always on: the other features work on students."
                          : !feature.enabled
                            ? "Not built yet. Switch it off now to keep it hidden when it arrives."
                            : feature.description}
                      </span>
                    </span>
                    {!on ? (
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                        Off
                      </span>
                    ) : null}
                  </label>
                </li>
              );
            })}
          </ul>

          {!off.includes("messaging") ? null : (
            <p className="mt-3 text-xs text-muted-foreground">
              With Messaging off the school sends no SMS at all, including parent
              texts from Discipline and Permissions. Its wallet is kept.
            </p>
          )}

          <DialogFooter className="mt-6">
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <SlidersHorizontal />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
