"use client";

import { LayoutDashboard, LogOut, Menu, Settings } from "lucide-react";
import { signOut } from "next-auth/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { SchoolLogo } from "@/components/shared/profile-photo";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { FEATURES, featureHref, type FeatureNav } from "@/lib/features";
import { cn } from "@/lib/utils";

type SidebarProps = {
  schoolId: string;
  schoolName: string;
  schoolLogoPublicId: string | null;
  schoolMeta: string;
  userName: string;
  roleLabel: string;
  /** Features this user is not offered, and entries that go somewhere else. */
  nav: FeatureNav;
};

/** Marks the feature whose section the current URL sits inside. */
function useActiveKey(schoolId: string) {
  const pathname = usePathname();
  const base = `/schools/${schoolId}`;

  if (pathname === base) {
    return "dashboard" as const;
  }

  if (pathname === `${base}/settings` || pathname.startsWith(`${base}/settings/`)) {
    return "settings" as const;
  }

  const feature = FEATURES.find(
    (candidate) =>
      pathname === featureHref(schoolId, candidate.key) ||
      pathname.startsWith(`${featureHref(schoolId, candidate.key)}/`),
  );

  return feature?.key ?? null;
}

function SidebarBody({
  schoolId,
  schoolName,
  schoolLogoPublicId,
  schoolMeta,
  userName,
  roleLabel,
  nav,
  onNavigate,
}: SidebarProps & { onNavigate?: () => void }) {
  const activeKey = useActiveKey(schoolId);

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-3 border-b border-sidebar-border py-4 pr-14 pl-4 lg:pr-4">
        <SchoolLogo
          name={schoolName}
          publicId={schoolLogoPublicId}
          className="size-9 rounded-lg text-sm"
          pixels={72}
          fallbackClassName="bg-sidebar-accent text-sidebar-accent-foreground"
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-sidebar-accent-foreground">
            {schoolName}
          </p>
          <p className="truncate text-xs text-sidebar-foreground/80">
            {schoolMeta}
          </p>
        </div>
      </div>

      <nav aria-label="School features" className="flex-1 overflow-y-auto p-3">
        <Link
          href={`/schools/${schoolId}`}
          onClick={onNavigate}
          aria-current={activeKey === "dashboard" ? "page" : undefined}
          className={cn(
            "flex items-center gap-2.5 rounded-lg border-l-4 px-3 py-2 text-sm font-medium transition-colors outline-none pointer-coarse:min-h-11 focus-visible:ring-2 focus-visible:ring-sidebar-ring",
            activeKey === "dashboard"
              ? "border-sidebar-primary bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
              : "border-transparent text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
          )}
        >
          <LayoutDashboard className="size-4 shrink-0" aria-hidden />
          Dashboard
        </Link>

        <p className="px-3 pt-5 pb-2 text-xs font-medium tracking-wide text-sidebar-foreground/60 uppercase">
          Features
        </p>

        <ul className="space-y-0.5">
          {FEATURES.filter((feature) => !nav.hidden.includes(feature.key)).map((feature) => {
            const active = activeKey === feature.key;

            return (
              <li key={feature.key}>
                <Link
                  href={nav.hrefs[feature.key] ?? featureHref(schoolId, feature.key)}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg border-l-4 px-3 py-2 text-sm font-medium transition-colors outline-none pointer-coarse:min-h-11 focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                    active
                      ? cn("bg-sidebar-accent font-semibold text-sidebar-accent-foreground", feature.accent.active)
                      : "border-transparent text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                  )}
                >
                  <feature.Icon className="size-4 shrink-0" aria-hidden />
                  {feature.name}
                </Link>
              </li>
            );
          })}
        </ul>

        {nav.settings ? (
          <>
            <p className="px-3 pt-5 pb-2 text-xs font-medium tracking-wide text-sidebar-foreground/60 uppercase">
              School
            </p>
            <Link
              href={`/schools/${schoolId}/settings`}
              onClick={onNavigate}
              aria-current={activeKey === "settings" ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg border-l-4 px-3 py-2 text-sm font-medium transition-colors outline-none pointer-coarse:min-h-11 focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                activeKey === "settings"
                  ? "border-sidebar-primary bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                  : "border-transparent text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
              )}
            >
              <Settings className="size-4 shrink-0" aria-hidden />
              Settings
            </Link>
          </>
        ) : null}
      </nav>

      <div className="border-t border-sidebar-border p-3">
        <div className="px-3 pb-2">
          <p className="truncate text-sm font-medium text-sidebar-accent-foreground">
            {userName}
          </p>
          <p className="truncate text-xs text-sidebar-foreground/80">
            {roleLabel}
          </p>
        </div>
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-foreground transition-colors outline-none hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground pointer-coarse:min-h-11 focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          <LogOut className="size-4 shrink-0" aria-hidden />
          Sign out
        </button>
      </div>
    </div>
  );
}

/** Desktop rail. Hidden below `lg`, where the sheet takes over. */
export function SchoolSidebar(props: SidebarProps) {
  return (
    <aside className="hidden w-64 shrink-0 border-r border-sidebar-border lg:block">
      <div className="sticky top-16 h-[calc(100dvh-4rem)]">
        <SidebarBody {...props} />
      </div>
    </aside>
  );
}

/**
 * Mobile trigger plus slide-over.
 *
 * It is rendered from the school layout because it lives in the shared header,
 * but the sidebar itself belongs to the (workspace) group. On the dashboard —
 * which has no rail, because the feature cards are the navigation — there is
 * nothing to open, so the trigger renders nothing.
 */
export function SchoolSidebarTrigger(props: SidebarProps) {
  // Every link in the body calls `onNavigate`, so the sheet closes itself on
  // navigation without needing to watch the pathname.
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  if (pathname === `/schools/${props.schoolId}`) {
    return null;
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Open school navigation"
          />
        }
      >
        <Menu />
      </SheetTrigger>

      <SheetContent side="left" className="w-72 p-0 text-sidebar-foreground sm:max-w-72">
        <SheetTitle className="sr-only">School navigation</SheetTitle>
        <SidebarBody {...props} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
