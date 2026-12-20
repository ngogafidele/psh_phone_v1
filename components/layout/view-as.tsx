"use client";

import { ArrowLeft, Eye, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "@/lib/toast";

import { Button } from "@/components/ui/button";
import {
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { setViewAsAction } from "@/lib/actions/view-as";
import { SchoolRole } from "@/lib/generated/prisma/enums";

/** What a System Monitor can view a school as; "SYSTEM_MONITOR" is their own view. */
export type ViewAs = SchoolRole | "SYSTEM_MONITOR";

const VIEW_LABELS: Record<ViewAs, string> = {
  SYSTEM_MONITOR: "System Monitor (me)",
  [SchoolRole.SCHOOL_ADMIN]: "School Administrator",
  [SchoolRole.STAFF]: "Staff",
};

/** Saves the view, then re-renders the page in it. */
function useSetViewAs() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const setView = (view: ViewAs) =>
    startTransition(async () => {
      const result = await setViewAsAction(view === "SYSTEM_MONITOR" ? null : view);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      router.refresh();
    });

  return { pending, setView };
}

/** The "View school as" choice in a System Monitor's account menu. */
export function ViewAsMenuItems({ current }: { current: ViewAs }) {
  const { pending, setView } = useSetViewAs();

  return (
    // Base UI wants the label inside the group it names.
    <DropdownMenuRadioGroup
      value={current}
      onValueChange={(value) => setView(value as ViewAs)}
    >
      <DropdownMenuLabel>View school as</DropdownMenuLabel>
      {(Object.keys(VIEW_LABELS) as ViewAs[]).map((view) => (
        <DropdownMenuRadioItem key={view} value={view} disabled={pending}>
          {VIEW_LABELS[view]}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

/**
 * Shown under the school header while a monitor views the school as someone
 * else, so the view is never mistaken for their own.
 */
export function ViewAsBanner({ view }: { view: SchoolRole }) {
  const { pending, setView } = useSetViewAs();
  const who = view === SchoolRole.STAFF ? "a staff member sees" : "its administrators see";

  return (
    <div className="border-b border-warning/30 bg-warning-soft">
      <div className="mx-auto flex w-full max-w-[96rem] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:px-6">
        <Eye className="size-4 shrink-0 text-warning-strong" aria-hidden />
        <p className="min-w-0 flex-1 text-sm text-warning-strong">
          You&apos;re seeing this school as {who} it. Anything you change is
          still saved as you, a System Monitor.
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setView("SYSTEM_MONITOR")}
          pending={pending}
          pendingLabel="Switching…"
        >
          Back to my view
        </Button>
      </div>
    </div>
  );
}

/**
 * A System Monitor in a school, in their own view: a slim bar saying so, with
 * the way back to every school (SM-25, system-monitor.md). The link lives
 * here rather than in the crowded header.
 */
export function MonitorBar({ schoolName }: { schoolName: string }) {
  return (
    <div data-print="hide" className="border-b border-info/25 bg-info-soft">
      <div className="mx-auto flex w-full max-w-[96rem] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 sm:px-6">
        <ShieldCheck className="size-4 shrink-0 text-info-strong" aria-hidden />
        <p className="min-w-0 flex-1 text-sm text-info-strong">
          You are a System Monitor in {schoolName}.
        </p>
        <Link
          href="/system"
          className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-info-strong underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
        >
          <ArrowLeft className="size-4" aria-hidden />
          All schools
        </Link>
      </div>
    </div>
  );
}
