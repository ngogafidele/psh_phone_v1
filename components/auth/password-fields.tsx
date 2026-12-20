"use client";

import { Check, Eye, EyeOff, X } from "lucide-react";
import { useState, type ComponentProps } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * A password box with a Show / Hide button (auth.md; AU-02, AU-07, AU-12).
 * Everything else — name, autoComplete, `ref` from react-hook-form — passes
 * straight to the input, so what the form posts does not change.
 */
export function PasswordInput({ className, ...props }: Omit<ComponentProps<typeof Input>, "type">) {
  const [shown, setShown] = useState(false);

  return (
    <div className="relative">
      <Input
        {...props}
        type={shown ? "text" : "password"}
        className={cn("h-11 pr-12 sm:h-10", className)}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setShown((value) => !value)}
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        aria-controls={props.id}
        className="absolute inset-y-0 right-0 h-full rounded-l-none text-muted-foreground hover:text-foreground pointer-coarse:min-w-11"
      >
        {shown ? <EyeOff /> : <Eye />}
      </Button>
    </div>
  );
}

/** One rule, with an icon and its words: never colour alone. */
function Rule({ met, children }: { met: boolean; children: React.ReactNode }) {
  return (
    <li className={cn("flex items-center gap-1.5", met ? "text-success-strong" : "text-muted-foreground")}>
      {met ? <Check className="size-4 shrink-0" aria-hidden /> : <X className="size-4 shrink-0" aria-hidden />}
      <span>
        {children}
        <span className="sr-only">{met ? " (done)" : " (not yet)"}</span>
      </span>
    </li>
  );
}

/**
 * The server's rules for a new password, checked as it is typed. Only a
 * preview: the server stays the authority.
 */
export function PasswordRules({
  id,
  password,
  current,
}: {
  id: string;
  password: string;
  /** For a change: the current password, which the new one must differ from. */
  current?: string;
}) {
  return (
    <ul id={id} className="space-y-1 text-sm" aria-live="polite">
      <Rule met={password.length >= 8}>At least 8 characters</Rule>
      {current !== undefined ? (
        <Rule met={password.length > 0 && password !== current}>
          Different from your current password
        </Rule>
      ) : null}
    </ul>
  );
}

/** Under "Repeat new password": whether the two agree, once both are typed. */
export function PasswordMatch({ password, confirm }: { password: string; confirm: string }) {
  if (!confirm) return null;

  const match = password === confirm;

  return (
    <p
      aria-live="polite"
      className={cn("flex items-center gap-1.5 text-sm", match ? "text-success-strong" : "text-danger-strong")}
    >
      {match ? <Check className="size-4 shrink-0" aria-hidden /> : <X className="size-4 shrink-0" aria-hidden />}
      {match ? "Passwords match" : "Passwords do not match yet"}
    </p>
  );
}
