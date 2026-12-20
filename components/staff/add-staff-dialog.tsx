"use client";

import { Loader2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  createStaffMemberAction,
  type CreateStaffMemberResult,
} from "@/app/schools/[schoolId]/(workspace)/staff/actions";
import { AccountLinkPanel } from "@/components/shared/account-link-panel";
import { Callout } from "@/components/shared/callout";
import { Button } from "@/components/ui/button";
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
import { FieldDescription, FieldGroup } from "@/components/ui/field";
import { StaffFormFields } from "@/components/staff/staff-form-fields";
import { EmploymentType, StaffPosition } from "@/lib/generated/prisma/enums";
import { createStaffMemberSchema } from "@/lib/schemas/staff";

type Created = Extract<CreateStaffMemberResult, { ok: true }>;

/**
 * Adds a staff member, and optionally a login for them.
 *
 * Shown to administrators only; the action refuses staff regardless. When a
 * login is created the dialog stays open on the result, because a school
 * administrator sees the setup link only here.
 */
export function AddStaffDialog({
  schoolId,
  nextStaffNumber,
  viewer,
  positionLabels,
}: {
  schoolId: string;
  /** The ID this person will most likely get; the server assigns the real one. */
  nextStaffNumber: string;
  /** A System Monitor can view the link again later; an administrator cannot. */
  viewer: "monitor" | "school";
  /** The school's position labels (`positionLabelsFor`). */
  positionLabels?: Record<StaffPosition, string>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [createLogin, setCreateLogin] = useState(false);

  function reset() {
    setErrors({});
    setFormError(null);
    setCreated(null);
    setCreateLogin(false);
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    const parsed = createStaffMemberSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      const result = await createStaffMemberAction(schoolId, formData);

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        return;
      }

      toast.success(`${result.name} added as ${result.staffNumber}.`);
      router.refresh();

      if (result.login) {
        setCreated(result);
      } else {
        setOpen(false);
        reset();
      }
    });
  }

  const today = new Date().toISOString().slice(0, 10);
  const id = (name: string) => `add-staff-${name}`;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger
        render={
          <Button>
            <UserPlus /> Add staff
          </Button>
        }
      />

      <DialogContent className="sm:max-w-2xl">
        {created ? (
          <CreatedPanel
            created={created}
            schoolId={schoolId}
            viewer={viewer}
            onDone={() => setOpen(false)}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Add a staff member</DialogTitle>
              <DialogDescription>
                The staff ID is assigned automatically. Teaching assignments are
                made from their profile afterwards.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={onSubmit} noValidate>
              <FieldGroup>
                {formError ? (
                  <Callout tone="danger" role="alert">
                    {formError}
                  </Callout>
                ) : null}

                <StaffFormFields
                  positionLabels={positionLabels}
                  idPrefix="add-staff"
                  errors={errors}
                  defaults={{
                    name: "",
                    gender: "",
                    dateOfBirth: "",
                    phone: "",
                    email: "",
                    position: StaffPosition.TEACHER,
                    positionOther: "",
                    employmentType: EmploymentType.FULL_TIME,
                    department: "",
                    qualification: "",
                    hireDate: today,
                  }}
                  staffNumber={{ value: nextStaffNumber, note: "assigned automatically" }}
                  emailRequired={createLogin}
                  autoFocusName
                />

                <div className="border-t border-border pt-4">
                  <label
                    htmlFor={id("createLogin")}
                    className="flex items-center gap-2 text-sm font-medium"
                  >
                    <Checkbox
                      id={id("createLogin")}
                      name="createLogin"
                      checked={createLogin}
                      onCheckedChange={(checked) => setCreateLogin(checked === true)}
                    />
                    Give them a login
                  </label>
                  <FieldDescription className="mt-1">
                    {createLogin
                      ? "A Staff login. You get a link to pass on, on which they choose a password and then sign in with their email, or, with only a mobile, choose a username or an email; it needs the email above or a Rwandan mobile as the phone. If the email already has an account, that account is added to this school and its password is not changed."
                      : "Leave unticked for staff who do not need to use the system."}
                  </FieldDescription>
                </div>
              </FieldGroup>

              <DialogFooter className="mt-6">
                <DialogClose render={<Button type="button" variant="outline" />}>
                  Cancel
                </DialogClose>
                <Button type="submit" disabled={pending}>
                  {pending ? <Loader2 className="animate-spin" /> : <UserPlus />}
                  Add staff member
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Shown after a create that issued a login, with its setup link. */
function CreatedPanel({
  created,
  schoolId,
  viewer,
  onDone,
}: {
  created: Created;
  schoolId: string;
  viewer: "monitor" | "school";
  onDone: () => void;
}) {
  const login = created.login!;

  return (
    <>
      <DialogHeader>
        <DialogTitle>{created.name} added</DialogTitle>
        <DialogDescription>
          Staff ID {created.staffNumber}, with a Staff login for this school.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        <div className="rounded-lg bg-secondary px-3 py-2 text-sm">
          <p className="text-muted-foreground">Login for</p>
          <p className="font-medium">{login.contact}</p>
        </div>

        {login.reusedExistingAccount ? (
          <p className="rounded-lg border border-info/25 bg-info-soft px-3 py-2 text-sm text-info-strong">
            That address already had an account, so it was given access to this
            school. Its existing password still applies — no new one was issued.
          </p>
        ) : login.setupLink ? (
          <AccountLinkPanel
            link={login.setupLink}
            delivery={login.delivery}
            holder="them"
            viewer={viewer}
          />
        ) : null}
      </div>

      <DialogFooter className="mt-6">
        <Button
          variant="outline"
          nativeButton={false}
          render={
            <Link href={`/schools/${schoolId}/staff/${created.staffMemberId}`} />
          }
        >
          Open profile
        </Button>
        <Button type="button" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </>
  );
}
