import { StatusBadge } from "@/components/shared/status-badge";
import { SmsStatus } from "@/lib/generated/prisma/enums";
import { SMS_STATUS_LABELS } from "@/lib/messaging/status-labels";
import { SMS_STATUS_TONE } from "@/lib/status-tones";

export function SmsStatusBadge({
  status,
  className,
}: {
  status: SmsStatus;
  className?: string;
}) {
  return (
    <StatusBadge tone={SMS_STATUS_TONE[status]} className={className}>
      {SMS_STATUS_LABELS[status]}
    </StatusBadge>
  );
}
