import { StatusBadge } from "@/components/shared/status-badge";
import { SmsCreditRequestStatus } from "@/lib/generated/prisma/enums";
import { creditRequestStatusLabel } from "@/lib/messaging/status-labels";
import { CREDIT_REQUEST_TONE } from "@/lib/status-tones";

export function CreditRequestStatusBadge({
  status,
  isAllocation = false,
  approvedQuantity = null,
  className,
}: {
  status: SmsCreditRequestStatus;
  isAllocation?: boolean;
  approvedQuantity?: number | null;
  className?: string;
}) {
  const reduced = isAllocation && approvedQuantity !== null && approvedQuantity < 0;

  return (
    <StatusBadge
      tone={reduced ? "neutral" : isAllocation ? "info" : CREDIT_REQUEST_TONE[status]}
      className={className}
    >
      {creditRequestStatusLabel(status, isAllocation, approvedQuantity)}
    </StatusBadge>
  );
}
