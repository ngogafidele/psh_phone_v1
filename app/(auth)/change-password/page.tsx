import { KeyRound } from "lucide-react";
import type { Metadata } from "next";

import { SignOutButton } from "@/components/auth/sign-out-button";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { Card } from "@/components/ui/card";
import {
  defaultLandingPath,
  requireUserForPasswordChange,
} from "@/lib/authz";

export const metadata: Metadata = {
  title: "Change password",
};

/**
 * Where an account issued a temporary password is sent, and where anyone else
 * can change theirs voluntarily.
 *
 * Uses `requireUserForPasswordChange` rather than `requireUser`: the latter
 * redirects flagged users *here*, so using it would loop.
 */
export default async function ChangePasswordPage() {
  const user = await requireUserForPasswordChange();

  // Computed with the flag still set, so it resolves to this page; the form
  // needs where to go *after* the change, hence the explicit fallback.
  const landingPath = user.mustChangePassword
    ? "/"
    : ((await defaultLandingPath(user)) ?? "/");

  return (
    // Top-aligned with a 16 px gutter on phones, as set-password (AU-13).
    <main id="main" tabIndex={-1} className="flex flex-1 items-start justify-center px-4 py-8 sm:items-center sm:px-6 sm:py-12">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-2 text-center">
          <span className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <KeyRound className="size-5.5" aria-hidden />
          </span>
          <h1 className="text-xl font-semibold tracking-tight text-white">
            {user.mustChangePassword ? "Set your password" : "Change password"}
          </h1>
          <p className="text-sm text-slate-300">
            {user.mustChangePassword
              ? "Your account was created with a temporary password. Choose your own before continuing."
              : "Choose a new password for your account."}
          </p>
        </div>

        <Card className="px-4 py-5 sm:px-6 sm:py-6">
          <ChangePasswordForm landingPath={landingPath} />
        </Card>

        <p className="text-center">
          {/* Light on the dark page: the ghost button's dark text was unreadable here. */}
          <SignOutButton
            variant="ghost"
            label="Sign out instead"
            className="text-white hover:bg-white/10 hover:text-white"
          />
        </p>
      </div>
    </main>
  );
}
