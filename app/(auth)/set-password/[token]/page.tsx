import { KeyRound, Link2Off } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SetPasswordForm } from "@/components/auth/set-password-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { findOpenAccountLink } from "@/lib/account-links";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { AccountLinkPurpose } from "@/lib/generated/prisma/enums";

export const metadata: Metadata = {
  title: "Set your password",
  // The address carries the link: never send it on as a Referer, never index it.
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

/**
 * Where an account link lands. Public: the link is the proof, so no session is
 * required, and opening the page never uses the link (mail scanners and chat
 * previews open links on their own). Only submitting the form does.
 *
 * An unusable link of any kind gets the same page, so it says nothing about
 * whether an account or a link exists.
 */
export default async function SetPasswordPage(
  props: PageProps<"/set-password/[token]">,
) {
  const { token } = await props.params;
  const link = await findOpenAccountLink(prisma, token);

  return (
    // Top-aligned with a 16 px gutter on phones, so Set password stays above
    // the keyboard (AU-08); centred from sm.
    <main id="main" tabIndex={-1} className="flex flex-1 items-start justify-center px-4 py-8 sm:items-center sm:px-6 sm:py-12">
      <div className="w-full max-w-sm space-y-6">
        {link ? (
          <>
            <div className="space-y-2 text-center">
              <span className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <KeyRound className="size-5.5" aria-hidden />
              </span>
              <h1 className="text-xl font-semibold tracking-tight text-white">
                {link.purpose === AccountLinkPurpose.SETUP
                  ? `Welcome, ${link.userName}`
                  : "Choose a new password"}
              </h1>
              <p className="text-sm text-slate-300">
                {link.choosesSignInName
                  ? "Choose a username, or enter your email, and a password to finish setting up your account."
                  : link.purpose === AccountLinkPurpose.SETUP
                    ? "Choose a password to finish setting up your account."
                    : `Choose a new password for ${link.userName}.`}{" "}
                This link works until {formatDateTime(link.expiresAt)}.
              </p>
            </div>

            <Card className="px-4 py-5 sm:px-6 sm:py-6">
              <SetPasswordForm
                token={token}
                signInName={link.signInName}
              />
            </Card>
          </>
        ) : (
          <Card className="space-y-4 px-6 py-6 text-center">
            <span className="mx-auto flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <Link2Off className="size-5.5" aria-hidden />
            </span>
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold tracking-tight">This link can no longer be used</h1>
              <p className="text-sm text-muted-foreground">
                It may have been used already, replaced by a newer link, or
                expired after 72 hours. Ask your school administrator, or Prime
                Systems Hub, for a new link.
              </p>
            </div>
            <Button variant="outline" nativeButton={false} render={<Link href="/login" />}>
              Go to sign in
            </Button>
          </Card>
        )}
      </div>
    </main>
  );
}
