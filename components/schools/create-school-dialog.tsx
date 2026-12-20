"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  createSchoolAction,
  type CreateSchoolResult,
} from "@/app/system/school-actions";
import { ClassificationFields } from "@/components/schools/classification-fields";
import { Callout } from "@/components/shared/callout";
import { focusFirstProblem } from "@/components/students/student-form-fields";
import { AccountLinkPanel } from "@/components/shared/account-link-panel";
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { RESIDENCY_LABELS } from "@/lib/format";
import { ResidencyType } from "@/lib/generated/prisma/enums";
import { createSchoolSchema, slugify } from "@/lib/schemas/school";

type Created = Extract<CreateSchoolResult, { ok: true }>;

export function CreateSchoolDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  /** Something typed and not yet created: closing asks first (SM-10). */
  const [dirty, setDirty] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  // Once the slug is edited by hand, the name stops overwriting it.
  const [slugEdited, setSlugEdited] = useState(false);

  function reset() {
    setErrors({});
    setFormError(null);
    setCreated(null);
    setName("");
    setSlug("");
    setSlugEdited(false);
  }

  function onNameChange(value: string) {
    setName(value);
    if (!slugEdited) {
      setSlug(slugify(value));
    }
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    const parsed = createSchoolSchema.safeParse(Object.fromEntries(formData));

    const form = event.currentTarget;

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      // The first field with an error takes focus (SM-10).
      focusFirstProblem(form);
      return;
    }

    startTransition(async () => {
      const result = await createSchoolAction(formData).catch(() => ({
        ok: false as const,
        error: "The school was not created: the connection dropped. What you entered is kept; try again.",
        fieldErrors: undefined,
      }));

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        focusFirstProblem(form);
        return;
      }

      setDirty(false);

      // Held on screen rather than closed, so the setup link can be copied.
      setCreated(result);
      toast.success(`${result.schoolName} created.`);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          if (pending) return;
          if (dirty && !window.confirm("Close without creating the school? What you entered will be lost.")) {
            return;
          }
          setDirty(false);
        }
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger
        render={
          <Button>
            <Plus /> Create school
          </Button>
        }
      />

      <DialogContent className="sm:max-w-2xl">
        {created ? (
          <CreatedPanel created={created} onDone={() => setOpen(false)} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Create a school</DialogTitle>
              <DialogDescription>
                Sets up the school, its academic year and terms, and its first
                administrator.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={onSubmit} onInput={() => setDirty(true)} noValidate>
              <FieldGroup>
                <p className="text-sm text-muted-foreground">
                  Fields marked <span aria-hidden className="text-danger-strong">*</span> are required.
                </p>

                <h3 className="text-sm font-semibold">School details</h3>

                <Field data-invalid={Boolean(errors.name)}>
                  <FieldLabel htmlFor="name">School name <span aria-hidden className="text-danger-strong">*</span></FieldLabel>
                  <Input
                    id="name"
                    name="name"
                    value={name}
                    onChange={(event) => onNameChange(event.target.value)}
                    placeholder="Kigali Heights Academy"
                    aria-invalid={Boolean(errors.name)}
                    autoFocus
                  />
                  <FieldError
                    errors={errors.name?.map((message) => ({ message }))}
                  />
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field data-invalid={Boolean(errors.slug)}>
                    <FieldLabel htmlFor="slug">Slug <span aria-hidden className="text-danger-strong">*</span></FieldLabel>
                    <Input
                      id="slug"
                      name="slug"
                      value={slug}
                      onChange={(event) => {
                        setSlugEdited(true);
                        setSlug(event.target.value);
                      }}
                      placeholder="kigali-heights-academy"
                      aria-invalid={Boolean(errors.slug)}
                    />
                    <FieldDescription>
                      Filled in from the name; edit it if you prefer.
                    </FieldDescription>
                    <FieldError
                      errors={errors.slug?.map((message) => ({ message }))}
                    />
                  </Field>

                  <Field data-invalid={Boolean(errors.location)}>
                    <FieldLabel htmlFor="location">Location <span aria-hidden className="text-danger-strong">*</span></FieldLabel>
                    <Input
                      id="location"
                      name="location"
                      placeholder="Gasabo, Kigali"
                      aria-invalid={Boolean(errors.location)}
                    />
                    <FieldError
                      errors={errors.location?.map((message) => ({ message }))}
                    />
                  </Field>

                  <Field data-invalid={Boolean(errors.studentNumberPrefix)}>
                    <FieldLabel htmlFor="studentNumberPrefix">
                      Student ID prefix <span aria-hidden className="text-danger-strong">*</span>
                    </FieldLabel>
                    <Input
                      id="studentNumberPrefix"
                      name="studentNumberPrefix"
                      placeholder="KHA"
                      autoCapitalize="characters"
                      aria-describedby="studentNumberPrefix-hint"
                      aria-invalid={Boolean(errors.studentNumberPrefix)}
                    />
                    <p
                      id="studentNumberPrefix-hint"
                      className="text-xs text-muted-foreground"
                    >
                      Student IDs are generated as PREFIX + year + 0001, e.g. KHA20260001.
                    </p>
                    <FieldError
                      errors={errors.studentNumberPrefix?.map((message) => ({
                        message,
                      }))}
                    />
                  </Field>
                </div>

                <ClassificationFields errors={errors} />

                <Field data-invalid={Boolean(errors.residency)}>
                  <FieldLabel htmlFor="residency">Boarding <span aria-hidden className="text-danger-strong">*</span></FieldLabel>
                  <NativeSelect
                    id="residency"
                    name="residency"
                    defaultValue={ResidencyType.DAY}
                    aria-invalid={Boolean(errors.residency)}
                  >
                    {Object.values(ResidencyType).map((value) => (
                      <option key={value} value={value}>
                        {RESIDENCY_LABELS[value]}
                      </option>
                    ))}
                  </NativeSelect>
                  <FieldError
                    errors={errors.residency?.map((message) => ({ message }))}
                  />
                </Field>

                <div className="border-t border-border pt-4">
                  <h3 className="text-sm font-semibold">School administrator</h3>
                  <p className="text-sm text-muted-foreground">
                    You get a link to pass on, on which they choose a password.
                    They sign in with their email; with only a mobile number,
                    they choose a username or an email there. It works once, for
                    72 hours. Give an email, a mobile number, or both.
                  </p>
                </div>

                <Field data-invalid={Boolean(errors.adminName)}>
                  <FieldLabel htmlFor="adminName">Full name <span aria-hidden className="text-danger-strong">*</span></FieldLabel>
                  <Input
                    id="adminName"
                    name="adminName"
                    aria-invalid={Boolean(errors.adminName)}
                  />
                  <FieldError
                    errors={errors.adminName?.map((message) => ({ message }))}
                  />
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field data-invalid={Boolean(errors.adminEmail)}>
                    <FieldLabel htmlFor="adminEmail">Email</FieldLabel>
                    <Input
                      id="adminEmail"
                      name="adminEmail"
                      type="email"
                      aria-invalid={Boolean(errors.adminEmail)}
                    />
                    <FieldDescription>
                      If this address already has an account, it is added as
                      administrator — its password is not changed.
                    </FieldDescription>
                    <FieldError
                      errors={errors.adminEmail?.map((message) => ({
                        message,
                      }))}
                    />
                  </Field>

                  <Field data-invalid={Boolean(errors.adminPhone)}>
                    <FieldLabel htmlFor="adminPhone">Mobile number</FieldLabel>
                    <Input
                      id="adminPhone"
                      name="adminPhone"
                      type="tel"
                      inputMode="tel"
                      placeholder="0788 123 456"
                      aria-invalid={Boolean(errors.adminPhone)}
                    />
                    <FieldDescription>
                      A Rwandan mobile. Without an email, the link goes here.
                    </FieldDescription>
                    <FieldError
                      errors={errors.adminPhone?.map((message) => ({
                        message,
                      }))}
                    />
                  </Field>
                </div>
              </FieldGroup>

              {formError ? (
                // Beside the button that was pressed, and focused.
                <div data-form-error tabIndex={-1} className="mt-6 rounded-lg outline-none">
                  <Callout tone="danger" role="alert">
                    {formError}
                  </Callout>
                </div>
              ) : null}

              <DialogFooter className="mt-6">
                <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
                  Cancel
                </DialogClose>
                <Button type="submit" pending={pending} pendingLabel="Creating…">
                  <Plus />
                  Create school
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Shown once after a successful create. The password is not recoverable. */
function CreatedPanel({
  created,
  onDone,
}: {
  created: Created;
  onDone: () => void;
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>{created.schoolName} created</DialogTitle>
        <DialogDescription>
          The school has an academic year, three terms and an administrator.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        <div className="rounded-lg bg-secondary px-3 py-2 text-sm">
          <p className="text-muted-foreground">Administrator</p>
          <p className="font-medium">{created.adminContact}</p>
        </div>

        {created.reusedExistingAccount ? (
          <p className="rounded-lg border border-info/25 bg-info-soft px-3 py-2 text-sm text-info-strong">
            That address already had an account, so it was added as
            administrator. Its existing password still applies — no new one was
            issued.
          </p>
        ) : created.setupLink ? (
          <AccountLinkPanel
            link={created.setupLink}
            delivery={created.delivery}
            holder="the administrator"
            viewer="monitor"
          />
        ) : null}
      </div>

      <DialogFooter className="mt-6">
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link href={`/schools/${created.schoolId}`} />}
        >
          Open the school
        </Button>
        <Button type="button" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </>
  );
}
