import { GraduationCap } from "lucide-react";
import Link from "next/link";

import { UserMenu } from "@/components/layout/user-menu";
import { SupportInboxLink } from "@/components/support/support-inbox-link";
import type { AuthUser } from "@/lib/authz";
import { APP_NAME } from "@/lib/constants";
import { initials } from "@/lib/format";
import { SystemRole } from "@/lib/generated/prisma/enums";

/**
 * Top bar for system-level pages. Deliberately carries no school feature
 * navigation — the school dashboard is the launchpad for those.
 */
export function SystemHeader({ user }: { user: AuthUser }) {
  const roleLabel =
    user.systemRole === SystemRole.SYSTEM_MONITOR
      ? "System Monitor"
      : "School user";

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card">
      <div className="mx-auto flex h-16 w-full max-w-[96rem] items-center justify-between gap-4 px-4 md:px-6">
        <Link
          href="/system"
          className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <GraduationCap className="size-4.5" aria-hidden />
          </span>
          <span className="text-sm font-semibold tracking-tight sm:text-base">
            {APP_NAME}
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <SupportInboxLink />
          <UserMenu
            name={user.name}
            email={user.signInName}
            roleLabel={roleLabel}
            initials={initials(user.name)}
          />
        </div>
      </div>
    </header>
  );
}
