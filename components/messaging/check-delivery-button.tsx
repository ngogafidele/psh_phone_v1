"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "@/lib/toast";

import { Button } from "@/components/ui/button";
import { checkSmsDeliveryAction } from "@/lib/actions/messaging";
import { SmsStatus } from "@/lib/generated/prisma/enums";

/**
 * Asks the provider about one accepted message. Per row and on request, not
 * for the whole broadcast at once: each check is a request against the same
 * hourly allowance the sending uses.
 */
export function CheckDeliveryButton({
  schoolId,
  smsMessageId,
  to,
}: {
  schoolId: string;
  smsMessageId: string;
  /** Who it went to, for the button's accessible name ("Check delivery to …"). */
  to?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function onCheck() {
    startTransition(async () => {
      const result = await checkSmsDeliveryAction(schoolId, smsMessageId).catch(() => ({
        ok: false as const,
        error: "Could not check: the connection dropped. Try again.",
      }));

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      if (result.status === SmsStatus.DELIVERED) {
        toast.success("Delivered to the parent's phone.");
      } else if (result.status === SmsStatus.FAILED) {
        toast.error("The message was not delivered.");
      } else {
        toast.info(
          `Not delivered yet${
            result.providerStatus ? ` — the provider says “${result.providerStatus}”` : ""
          }.`,
        );
      }

      router.refresh();
    });
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onCheck}
      pending={pending}
      pendingLabel="Checking…"
      aria-label={to ? `Check delivery to ${to}` : undefined}
    >
      <RefreshCw />
      Check delivery
    </Button>
  );
}
