import { Clock } from "lucide-react";

import { StatusBadge } from "@/components/shared/status-badge";
import { PERMISSION_STATUS_LABELS, type PermissionStatus } from "@/lib/permissions";
import { PERMISSION_STATUS_TONE } from "@/lib/status-tones";

export function PermissionStatusBadge({
  status,
  late = false,
}: {
  status: PermissionStatus;
  /** Returned, but after the time they were due. */
  late?: boolean;
}) {
  return (
    <StatusBadge
      tone={PERMISSION_STATUS_TONE[status]}
      icon={status === "overdue" ? Clock : undefined}
    >
      {PERMISSION_STATUS_LABELS[status]}
      {late ? " late" : ""}
    </StatusBadge>
  );
}
