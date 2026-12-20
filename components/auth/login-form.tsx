"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, LogIn } from "lucide-react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";

import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/auth/password-fields";
import { APP_NAME } from "@/lib/constants";
import { credentialsSchema, type Credentials } from "@/lib/schemas/auth";

/**
 * Deliberately one message for an unknown name, a wrong password, a switched-off
 * account and one whose password was never set, so it reveals none of them.
 */
const CREDENTIALS_ERROR =
  "That username or email and password don't match, or this account can't sign in yet. Check that Caps Lock is off and try again.";

/** No answer, or not next-auth's: the connection, the server or the database. */
const CONNECTION_ERROR = `Couldn't reach ${APP_NAME}. Check your internet connection and try again in a moment.`;

export function LoginForm({
  callbackUrl,
  helpPhone,
}: {
  callbackUrl: string;
  /** Prime Systems Hub's number, offered in the alert when sign-in fails. */
  helpPhone: { display: string; tel: string };
}) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  // The form stops "submitting" as soon as sign-in answers, but the school's
  // page can take seconds to load on mobile data. Until it replaces this one,
  // the button keeps saying so rather than inviting a second press. The page
  // unmounts on arrival, so this is never reset.
  const [redirecting, setRedirecting] = useState(false);

  const errorRef = useRef<HTMLDivElement>(null);

  const {
    register,
    handleSubmit,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<Credentials>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: { identifier: "", password: "" },
  });

  // A failed sign-in: the message by the button takes focus, so it is read
  // out and in view (AU-03).
  useEffect(() => {
    if (formError) errorRef.current?.focus();
  }, [formError]);

  // Straight into the first box with a mouse; not on a touch screen, where
  // the keyboard would rise over the heading (AU-05).
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) {
      setFocus("identifier");
    }
  }, [setFocus]);

  async function onSubmit(values: Credentials) {
    setFormError(null);

    // Offline, next-auth's first request fails and it navigates to its error
    // route, leaving the form for the browser's own offline page.
    if (!navigator.onLine) {
      setFormError(CONNECTION_ERROR);
      return;
    }

    let result: Awaited<ReturnType<typeof signIn>>;

    try {
      result = await signIn("credentials", {
        identifier: values.identifier,
        password: values.password,
        redirect: false,
      });
    } catch {
      // The request was lost, or a proxy answered with a page instead of JSON.
      setFormError(CONNECTION_ERROR);
      return;
    }

    if (!result || result.error) {
      // Only next-auth's refusal is a credentials problem. Anything else (no
      // result, or authorize throwing because the database is unreachable) is
      // not the user's password, and saying so would send them the wrong way.
      setFormError(
        result?.error === "CredentialsSignin" ? CREDENTIALS_ERROR : CONNECTION_ERROR,
      );
      return;
    }

    setRedirecting(true);
    router.replace(callbackUrl);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Field data-invalid={Boolean(errors.identifier)}>
          <FieldLabel htmlFor="identifier">Username or email</FieldLabel>
          <Input
            id="identifier"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={Boolean(errors.identifier)}
            className="h-11 sm:h-10"
            {...register("identifier")}
          />
          <FieldError errors={[errors.identifier]} />
        </Field>

        <Field data-invalid={Boolean(errors.password)}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            aria-invalid={Boolean(errors.password)}
            {...register("password")}
          />
          <FieldError errors={[errors.password]} />
        </Field>

        {formError ? (
          <div
            ref={errorRef}
            role="alert"
            tabIndex={-1}
            className="space-y-2 outline-none rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger-strong"
          >
            <p>{formError}</p>
            <p>
              Still can&apos;t sign in? Ask your school administrator, or call
              Prime Systems Hub on{" "}
              <a
                href={`tel:${helpPhone.tel}`}
                className="font-medium whitespace-nowrap underline underline-offset-2 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {helpPhone.display}
              </a>
              .
            </p>
          </div>
        ) : null}

        <Button
          type="submit"
          size="lg"
          disabled={isSubmitting || redirecting}
          className="h-11 w-full sm:h-10"
        >
          {redirecting ? (
            <>
              <Loader2 className="animate-spin" /> Signed in, opening…
            </>
          ) : isSubmitting ? (
            <>
              <Loader2 className="animate-spin" /> Signing in…
            </>
          ) : (
            <>
              <LogIn /> Sign in
            </>
          )}
        </Button>
      </FieldGroup>
    </form>
  );
}
