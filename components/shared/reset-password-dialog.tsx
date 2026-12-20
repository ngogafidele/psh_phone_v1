"use client";

import { KeyRound, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { AccountLinkPanel } from "@/components/shared/account-link-panel";
import { Callout } from "@/components/shared/callout";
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
import type { LinkDelivery } from "@/lib/account-link-delivery";
import type { ResetPasswordResult } from "@/lib/password-reset";

/**
 * Confirm, then reset the password and show the RESET link to pass on.
 *
 * `reset` is a Server Action already bound to its target on the server page,
 * so this component never holds or sends an account id of its own.
 */
export function ResetPasswordDialog({
  name,
  signInName,
  reset,
  viewer,
}: {
  name: string;
  /** Null for an account whose holder has not chosen a username yet. */
  signInName: string | null;
  reset: () => Promise<ResetPasswordResult>;
  /** Decides whether the panel says the link can be viewed again. */
  viewer: "monitor" | "school";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<{ url: string; expiresAt: Date } | null>(null);
  const [delivery, setDelivery] = useState<LinkDelivery | null>(null);

  function confirm() {
    setError(null);

    startTransition(async () => {
      const result = await reset();

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setLink(result.link);
      setDelivery(result.delivery);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setError(null);
          setLink(null);
          setDelivery(null);
        }
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <KeyRound /> Reset password
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {link ? `Reset link for ${name}` : `Reset ${name}'s password?`}
          </DialogTitle>
          <DialogDescription>
            {link
              ? signInName
                ? `They open it to choose a new password, then sign in as ${signInName}.`
                : "They open it to choose a username and a password."
              : "Their current password stops working immediately. You get a link to pass on, which lets them choose a new one."}
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <Callout tone="danger" role="alert">
            {error}
          </Callout>
        ) : null}

        {link ? <AccountLinkPanel link={link} delivery={delivery} holder="them" viewer={viewer} /> : null}

        <DialogFooter>
          {link ? (
            <DialogClose render={<Button type="button" />}>Done</DialogClose>
          ) : (
            <>
              <DialogClose render={<Button type="button" variant="outline" />}>
                Cancel
              </DialogClose>
              <Button type="button" onClick={confirm} disabled={pending}>
                {pending ? <Loader2 className="animate-spin" /> : <KeyRound />}
                Reset password
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
