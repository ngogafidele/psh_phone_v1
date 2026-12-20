"use client";

import { ChevronDown, LogOut } from "lucide-react";
import { signOut } from "next-auth/react";

import { ViewAsMenuItems, type ViewAs } from "@/components/layout/view-as";
import { InstallAppItem } from "@/components/pwa/install-app-item";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { clearAppCaches } from "@/lib/pwa/install-prompt";
import { cn } from "@/lib/utils";

/**
 * Identity and sign-out. Takes its data as props from a Server Component, so
 * the app needs no SessionProvider and nothing about the user is fetched twice.
 */
export function UserMenu({
  name,
  email,
  roleLabel,
  initials,
  viewAs,
  className,
}: {
  name: string;
  email: string;
  roleLabel: string;
  initials: string;
  /** A System Monitor inside a school: the view they chose, offered to change. */
  viewAs?: ViewAs;
  className?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
        aria-label={`Account menu for ${name}`}
      >
        <Avatar>
          <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary">
            {initials}
          </AvatarFallback>
        </Avatar>

        <span className="hidden min-w-0 sm:block">
          <span className="block truncate text-sm font-medium">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {roleLabel}
          </span>
        </span>

        <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-60">
        <div className="px-2 py-1.5">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{email}</p>
          <p className="mt-1 text-xs text-muted-foreground">{roleLabel}</p>
        </div>

        <DropdownMenuSeparator />

        {viewAs ? (
          <>
            <ViewAsMenuItems current={viewAs} />
            <DropdownMenuSeparator />
          </>
        ) : null}

        <InstallAppItem />

        <DropdownMenuItem
          onClick={async () => {
            // A shared phone keeps nothing from the last person.
            await clearAppCaches();
            await signOut({ callbackUrl: "/login" });
          }}
        >
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
