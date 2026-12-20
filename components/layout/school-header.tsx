import { ArrowLeft, CalendarRange } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { UserMenu } from "@/components/layout/user-menu";
import type { ViewAs } from "@/components/layout/view-as";
import { SchoolLogo } from "@/components/shared/profile-photo";
import { Badge } from "@/components/ui/badge";
import type { AuthUser } from "@/lib/authz";
import {
  initials,
  RESIDENCY_LABELS,
  schoolClassificationLabel,
} from "@/lib/format";
import type { AcademicYear, School, Term } from "@/lib/generated/prisma/client";
import { SchoolRole } from "@/lib/generated/prisma/enums";

const ROLE_LABELS: Record<string, string> = {
  [SchoolRole.SCHOOL_ADMIN]: "School Administrator",
  [SchoolRole.STAFF]: "Staff",
  SYSTEM_MONITOR: "System Monitor",
};

/**
 * Persistent top bar for every route inside a school: identity on the left,
 * the account menu on the right.
 *
 * `leading` is where the workspace layout injects its mobile sidebar trigger,
 * and `search` where it injects the student lookup. Both are slots rather than
 * imports so this component stays presentational and the layout decides what a
 * given surface carries.
 *
 * The way out is deliberately conditional. A school user has no cross-school
 * page to return to — the workspace is the whole application for them — but a
 * System Monitor is passing through and needs to get back to the estate view.
 */
export function SchoolHeader({
  school,
  academicYear,
  term,
  user,
  role,
  leading,
  search,
  support,
  showBackToSystem = false,
  viewAs,
}: {
  school: School;
  academicYear: AcademicYear | null;
  term: Term | null;
  user: AuthUser;
  role: string;
  leading?: ReactNode;
  /** Student lookup; renders itself only on the student-facing pages. */
  search?: ReactNode;
  /** The Support button: a user's own chat, or a monitor's way to all of them. */
  support?: ReactNode;
  /** Only ever true for a System Monitor. */
  showBackToSystem?: boolean;
  /** Only for a System Monitor: the view they chose, changed from the account menu. */
  viewAs?: ViewAs;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card">
      <div className="mx-auto flex h-16 w-full max-w-[96rem] items-center gap-2 px-4 sm:gap-3 sm:px-6">
        {leading}

        {showBackToSystem ? (
          <Link
            href="/system"
            aria-label="All schools"
            className="flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-muted-foreground transition-colors outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 pointer-coarse:min-w-11 max-sm:justify-center"
          >
            <ArrowLeft className="size-4" aria-hidden />
            {/* An icon on phones, where the header has no room for words. */}
            <span className="hidden sm:inline">All schools</span>
          </Link>
        ) : null}

        <SchoolLogo
          name={school.name}
          publicId={school.logoPublicId}
          className="size-9 rounded-lg text-sm"
          pixels={72}
        />

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold tracking-tight sm:text-base">
            {school.name}
          </p>
          <div className="hidden items-center gap-1.5 sm:flex">
            <span className="truncate text-xs text-muted-foreground">
              {schoolClassificationLabel(school)} ·{" "}
              {RESIDENCY_LABELS[school.residency]}
            </span>
          </div>
        </div>

        {search}

        {academicYear ? (
          <Badge variant="outline" className="hidden h-7 gap-1.5 md:inline-flex">
            <CalendarRange className="size-3.5" aria-hidden />
            {academicYear.name}
            {term ? ` · ${term.name}` : ""}
          </Badge>
        ) : null}

        {support}

        <UserMenu
          name={user.name}
          email={user.signInName}
          roleLabel={ROLE_LABELS[role] ?? role}
          initials={initials(user.name)}
          viewAs={viewAs}
        />
      </div>
    </header>
  );
}
