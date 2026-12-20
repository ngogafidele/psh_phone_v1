"use client";

import { Check, Copy, Loader2, RefreshCw, Send, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  deleteAccountLinkAction,
  newAccountLinkAction,
  sendAccountLinkAgainAction,
} from "@/app/system/account-actions";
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

export function CopyAccountLinkButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy — select the link and copy it manually.");
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={copy}>
      {copied ? <Check /> : <Copy />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

/** One line on how a link went out, for a toast. */
function deliveryLine(delivery: LinkDelivery) {
  if (delivery.via === "none") {
    return delivery.reason;
  }

  const verb = delivery.via === "email" ? "Emailed" : "Texted";

  return delivery.status === "sent"
    ? `${verb} to ${delivery.to}.`
    : `Not ${verb.toLowerCase()}: ${delivery.reason}`;
}

/**
 * Sends the same, still-working link again, by email or by SMS — one click,
 * since nothing is replaced. The toast says how it went.
 */
export function SendAccountLinkAgainButton({ userId }: { userId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function send() {
    startTransition(async () => {
      const result = await sendAccountLinkAgainAction(userId);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      const line = `${result.name}'s link: ${deliveryLine(result.delivery)}`;

      if (result.delivery.via !== "none" && result.delivery.status === "sent") {
        toast.success(line);
      } else {
        toast.error(line);
      }

      router.refresh();
    });
  }

  return (
    <Button type="button" variant="outline" size="sm" disabled={pending} onClick={send}>
      {pending ? <Loader2 className="animate-spin" /> : <Send />}
      Send again
    </Button>
  );
}

/**
 * Replaces an account's open link with a new one, confirmed first because the
 * old link stops working — it may already be in the holder's hands.
 */
export function NewAccountLinkButton({
  userId,
  name,
  expired,
}: {
  userId: string;
  name: string;
  expired: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function issue() {
    startTransition(async () => {
      const result = await newAccountLinkAction(userId);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(
        `New link for ${result.name}. ${deliveryLine(result.delivery)}` +
          (result.delivery.via !== "none" && result.delivery.status === "sent"
            ? ""
            : " Copy it from System links."),
      );
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant={expired ? "default" : "outline"} size="sm" />}>
        <RefreshCw />
        New link
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Issue a new link for {name}?</DialogTitle>
          <DialogDescription>
            {expired
              ? "Their link has expired. The new one works once, for 72 hours."
              : "Their current link stops working at once. The new one works once, for 72 hours."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <Button type="button" disabled={pending} onClick={issue}>
            {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Issue new link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Deletes a link nobody has used: it stops working at once and leaves the
 * list. Confirmed, because the holder may be about to open it. The account
 * stays; resetting its password issues it a new link.
 */
export function DeleteAccountLinkButton({ linkId, name }: { linkId: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function remove() {
    startTransition(async () => {
      const result = await deleteAccountLinkAction(linkId);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(`Link for ${result.name} deleted.`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={<Button variant="ghost" size="sm" aria-label={`Delete the link for ${name}`} />}
      >
        <Trash2 />
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete the link for {name}?</DialogTitle>
          <DialogDescription>
            It stops working at once and leaves System links. Their account is
            kept: to give them a way in later, reset their password, which
            issues a new link.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <Button type="button" variant="destructive" disabled={pending} onClick={remove}>
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
            Delete link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
