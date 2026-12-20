import {
  CircleAlert,
  CircleCheck,
  Info,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import type { StatusTone } from "@/lib/status-tones";

type CalloutTone = Exclude<StatusTone, "neutral">;

const TONES: Record<CalloutTone, { classes: string; Icon: LucideIcon }> = {
  danger: { classes: "border-danger/25 bg-danger-soft text-danger-strong", Icon: CircleAlert },
  warning: { classes: "border-warning/30 bg-warning-soft text-warning-strong", Icon: TriangleAlert },
  info: { classes: "border-info/25 bg-info-soft text-info-strong", Icon: Info },
  success: { classes: "border-success/25 bg-success-soft text-success-strong", Icon: CircleCheck },
};

/**
 * A boxed message inside a form, dialog or page: a form error, a warning
 * before a costly step, a confirmation. Soft tint, strong text and an icon, so
 * the meaning never rests on colour alone (MASTER §3.2, §6.2; audit SH-15).
 *
 * Pass role="alert" for an error the person must hear now; role="status" for
 * news that can wait.
 */
export function Callout({
  tone,
  title,
  children,
  icon,
  role,
  id,
  className,
}: {
  tone: CalloutTone;
  title?: ReactNode;
  children?: ReactNode;
  /** Another icon, or false for none. */
  icon?: LucideIcon | false;
  role?: "alert" | "status";
  id?: string;
  className?: string;
}) {
  const { classes, Icon: DefaultIcon } = TONES[tone];
  const Icon = icon === false ? null : (icon ?? DefaultIcon);

  return (
    <div
      id={id}
      role={role}
      data-slot="callout"
      className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-sm", classes, className)}
    >
      {Icon ? <Icon className="mt-0.5 size-4 shrink-0" aria-hidden /> : null}
      <div className="min-w-0 flex-1 space-y-1 break-words">
        {title ? <p className="font-medium">{title}</p> : null}
        {children}
      </div>
    </div>
  );
}
