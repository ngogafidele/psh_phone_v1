"use client";

import { KeyRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { changePasswordAction } from "@/app/(auth)/change-password/actions";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/shared/callout";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  PasswordInput,
  PasswordMatch,
  PasswordRules,
} from "@/components/auth/password-fields";
import { changePasswordSchema } from "@/lib/schemas/auth";

export function ChangePasswordForm({ landingPath }: { landingPath: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  // Typed so far, for the checklist and the match line (AU-12).
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const errorRef = useRef<HTMLDivElement>(null);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    const parsed = changePasswordSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      const result = await changePasswordAction(formData).catch(() => ({
        ok: false as const,
        error: "Your password was not changed: the connection dropped. Try again.",
        fieldErrors: undefined,
      }));

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        requestAnimationFrame(() => errorRef.current?.focus());
        return;
      }

      // The flag is cleared server-side; refresh so the gate stops redirecting.
      router.replace(landingPath);
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <Field data-invalid={Boolean(errors.currentPassword)}>
          <FieldLabel htmlFor="currentPassword">Current password</FieldLabel>
          <PasswordInput
            id="currentPassword"
            name="currentPassword"
            autoComplete="current-password"
            autoFocus
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
            aria-invalid={Boolean(errors.currentPassword)}
          />
          <FieldError
            errors={errors.currentPassword?.map((message) => ({ message }))}
          />
        </Field>

        <Field data-invalid={Boolean(errors.newPassword)}>
          <FieldLabel htmlFor="newPassword">New password</FieldLabel>
          <PasswordInput
            id="newPassword"
            name="newPassword"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-describedby="newPassword-rules"
            aria-invalid={Boolean(errors.newPassword)}
          />
          <PasswordRules id="newPassword-rules" password={password} current={current} />
          <FieldError
            errors={errors.newPassword?.map((message) => ({ message }))}
          />
        </Field>

        <Field data-invalid={Boolean(errors.confirmPassword)}>
          <FieldLabel htmlFor="confirmPassword">Repeat new password</FieldLabel>
          <PasswordInput
            id="confirmPassword"
            name="confirmPassword"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            aria-invalid={Boolean(errors.confirmPassword)}
          />
          <PasswordMatch password={password} confirm={confirm} />
          <FieldError
            errors={errors.confirmPassword?.map((message) => ({ message }))}
          />
        </Field>

        {formError ? (
          <div ref={errorRef} tabIndex={-1} className="rounded-lg outline-none">
            <Callout tone="danger" role="alert">
              {formError}
            </Callout>
          </div>
        ) : null}

        <Button type="submit" size="lg" pending={pending} pendingLabel="Saving…" className="h-11 sm:h-10">
          <KeyRound />
          Set new password
        </Button>
      </FieldGroup>
    </form>
  );
}
