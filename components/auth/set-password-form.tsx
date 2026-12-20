"use client";

import { CheckCircle2, KeyRound, LogIn } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";

import { setPasswordAction } from "@/app/(auth)/set-password/[token]/actions";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/shared/callout";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  PasswordInput,
  PasswordMatch,
  PasswordRules,
} from "@/components/auth/password-fields";
import { setPasswordSchema } from "@/lib/schemas/auth";

export function SetPasswordForm({
  token,
  signInName,
}: {
  token: string;
  /** What they already sign in with; null when they choose a username or email here. */
  signInName: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // Typed so far, for the checklist and the match line (AU-07).
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const errorRef = useRef<HTMLDivElement>(null);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    const parsed = setPasswordSchema.safeParse(Object.fromEntries(formData));

    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors as Record<string, string[]>);
      return;
    }

    startTransition(async () => {
      const result = await setPasswordAction(formData).catch(() => ({
        ok: false as const,
        error: "Your password was not set: the connection dropped. Try again.",
        fieldErrors: undefined,
      }));

      if (!result.ok) {
        setFormError(result.error);
        setErrors(result.fieldErrors ?? {});
        // By the button, and read out (AU-09).
        requestAnimationFrame(() => errorRef.current?.focus());
        return;
      }

      setDone(result.signInName);
    });
  }

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <CheckCircle2 className="mx-auto size-8 text-success" aria-hidden />
        <div className="space-y-1">
          <p className="font-medium">Your password is set.</p>
          <p className="text-sm text-muted-foreground">
            Sign in with <span className="font-medium text-foreground">{done}</span>{" "}
            and your new password.
          </p>
        </div>
        <Button size="lg" className="w-full" nativeButton={false} render={<Link href="/login" />}>
          <LogIn />
          Sign in
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <input type="hidden" name="token" value={token} />
      <FieldGroup>
        {signInName === null ? (
          <Field data-invalid={Boolean(errors.signInName)}>
            <FieldLabel htmlFor="signInName">Username or email</FieldLabel>
            <Input
              id="signInName"
              name="signInName"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              aria-invalid={Boolean(errors.signInName)}
              className="h-11 sm:h-10"
            />
            <FieldDescription>
              What you will sign in with: your email, or a username of 3–30
              letters, numbers, dots or underscores, such as jean.mugisha.
            </FieldDescription>
            <FieldError errors={errors.signInName?.map((message) => ({ message }))} />
          </Field>
        ) : (
          <Field>
            <FieldLabel htmlFor="signInName">You will sign in with</FieldLabel>
            <Input
              id="signInName"
              value={signInName}
              readOnly
              autoComplete="username"
              className="h-11 sm:h-10"
            />
          </Field>
        )}

        <Field data-invalid={Boolean(errors.newPassword)}>
          <FieldLabel htmlFor="newPassword">New password</FieldLabel>
          <PasswordInput
            id="newPassword"
            name="newPassword"
            autoComplete="new-password"
            autoFocus={signInName !== null}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-describedby="newPassword-rules"
            aria-invalid={Boolean(errors.newPassword)}
          />
          <PasswordRules id="newPassword-rules" password={password} />
          <FieldError errors={errors.newPassword?.map((message) => ({ message }))} />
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
          <FieldError errors={errors.confirmPassword?.map((message) => ({ message }))} />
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
          Set password
        </Button>
      </FieldGroup>
    </form>
  );
}
