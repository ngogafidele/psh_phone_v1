import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { STAFF_STATUS_TONE } from "@/lib/status-tones";
import {
  EMPLOYMENT_TYPE_LABELS,
  formatDate,
  STAFF_STATUS_LABELS,
  staffPositionLabel,
} from "@/lib/format";
import type { StaffPosition } from "@/lib/generated/prisma/enums";
import type { StaffDirectory } from "@/lib/queries/staff";
import { isTeachingPosition } from "@/lib/staff";
import { cn } from "@/lib/utils";

type SortKey = "name" | "staffNumber" | "position" | "hireDate";

/** Builds a URL that keeps the current filters and changes only what is passed. */
function withParams(
  base: string,
  current: Record<string, string | undefined>,
  changes: Record<string, string | undefined>,
) {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries({ ...current, ...changes })) {
    if (value) {
      params.set(key, value);
    }
  }

  const query = params.toString();

  return query ? `${base}?${query}` : base;
}

function sortState(params: Record<string, string | undefined>, sortKey: SortKey) {
  const active = ((params.sort ?? "name") as SortKey) === sortKey;
  const direction = params.direction === "desc" ? "desc" : "asc";

  return { active, direction } as const;
}

function SortLink({
  label,
  sortKey,
  base,
  params,
}: {
  label: string;
  sortKey: SortKey;
  base: string;
  params: Record<string, string | undefined>;
}) {
  const { active, direction } = sortState(params, sortKey);
  const nextDirection = active && direction === "asc" ? "desc" : "asc";
  const Icon = !active ? ArrowUpDown : direction === "asc" ? ArrowUp : ArrowDown;

  return (
    <Link
      href={withParams(base, params, {
        sort: sortKey,
        direction: nextDirection,
        page: undefined,
      })}
      className="inline-flex items-center gap-1 rounded transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label}
      <Icon aria-hidden className={cn("size-3.5", active ? "text-primary" : "opacity-50")} />
    </Link>
  );
}

function ariaSort(params: Record<string, string | undefined>, sortKey: SortKey) {
  const { active, direction } = sortState(params, sortKey);

  if (!active) return "none" as const;

  return direction === "asc" ? ("ascending" as const) : ("descending" as const);
}

type Member = StaffDirectory["members"][number];

/**
 * The staff directory. On a phone each member is a card that keeps every fact
 * the desktop shows (SF-01) — contract, department and hire date included —
 * and the whole card opens the profile (SF-02).
 */
export function StaffTable({
  directory,
  schoolId,
  basePath,
  params,
  canOpenProfile,
  positionLabels,
}: {
  directory: StaffDirectory;
  schoolId: string;
  basePath: string;
  params: Record<string, string | undefined>;
  /**
   * Whether a row links to its profile. Every member sees the list, but only
   * administrators and the head teacher open other people's profiles; a row
   * that would only lead to a 404 is plain text instead.
   */
  canOpenProfile: (staffMemberId: string) => boolean;
  /** The school's position labels (`positionLabelsFor`). */
  positionLabels?: Record<StaffPosition, string>;
}) {
  const { members, page, pageCount, total, perPage } = directory;
  const from = (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, total);

  const columns: ResponsiveColumn<Member>[] = [
    {
      key: "name",
      header: <SortLink label="Name" sortKey="name" base={basePath} params={params} />,
      ariaSort: ariaSort(params, "name"),
      card: "title",
      className: "min-w-40 whitespace-normal",
      cell: (member) => member.name,
    },
    {
      key: "staffNumber",
      header: <SortLink label="Staff ID" sortKey="staffNumber" base={basePath} params={params} />,
      ariaSort: ariaSort(params, "staffNumber"),
      card: "meta",
      cell: (member) => <span className="font-mono text-xs">{member.staffNumber}</span>,
    },
    {
      key: "position",
      header: <SortLink label="Position" sortKey="position" base={basePath} params={params} />,
      ariaSort: ariaSort(params, "position"),
      card: "meta",
      cell: (member) => (
        <span className="inline-flex items-center gap-2">
          {staffPositionLabel(member, positionLabels)}
          {isTeachingPosition(member.position) ? (
            <Badge variant="secondary" className="hidden md:inline-flex">
              Teaching
            </Badge>
          ) : null}
        </span>
      ),
    },
    {
      key: "contract",
      header: "Contract",
      card: "meta",
      cell: (member) => EMPLOYMENT_TYPE_LABELS[member.employmentType],
    },
    {
      // On a phone only when there is one; an empty line is noise there.
      key: "department",
      header: "Department",
      card: "meta",
      className: "text-muted-foreground",
      cell: (member) => member.department,
    },
    {
      key: "hired",
      header: <SortLink label="Hired" sortKey="hireDate" base={basePath} params={params} />,
      ariaSort: ariaSort(params, "hireDate"),
      card: "meta",
      className: "whitespace-nowrap text-muted-foreground",
      cell: (member) => (
        <>
          <span className="md:hidden">Hired </span>
          {formatDate(member.hireDate)}
        </>
      ),
    },
    {
      key: "status",
      header: "Status",
      card: "badge",
      cell: (member) => (
        <StatusBadge tone={STAFF_STATUS_TONE[member.status]}>
          {STAFF_STATUS_LABELS[member.status]}
        </StatusBadge>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <ResponsiveTable
        label="Staff"
        rows={members}
        columns={columns}
        rowKey={(member) => member.id}
        rowHref={(member) =>
          canOpenProfile(member.id) ? `/schools/${schoolId}/staff/${member.id}` : undefined
        }
        className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
      />

      {total > 0 ? (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            Showing <span className="font-medium text-foreground">{from}</span>–
            <span className="font-medium text-foreground">{to}</span> of{" "}
            <span className="font-medium text-foreground">{total}</span>
          </p>

          {pageCount > 1 ? (
            <nav aria-label="Pagination" className="flex items-center gap-2">
              <PageLink
                base={basePath}
                params={params}
                page={page - 1}
                disabled={page <= 1}
                label="Previous"
              />
              <span className="text-sm text-muted-foreground tabular-nums">
                Page {page} of {pageCount}
              </span>
              <PageLink
                base={basePath}
                params={params}
                page={page + 1}
                disabled={page >= pageCount}
                label="Next"
              />
            </nav>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function PageLink({
  base,
  params,
  page,
  disabled,
  label,
}: {
  base: string;
  params: Record<string, string | undefined>;
  page: number;
  disabled: boolean;
  label: string;
}) {
  const classes =
    "inline-flex h-9 items-center rounded-lg border border-input px-3 text-sm font-medium transition-colors outline-none pointer-coarse:h-11 pointer-coarse:px-4 focus-visible:ring-2 focus-visible:ring-ring";

  if (disabled) {
    return (
      <span
        aria-disabled="true"
        className={cn(classes, "cursor-not-allowed text-muted-foreground opacity-50")}
      >
        {label}
      </span>
    );
  }

  return (
    <Link
      href={withParams(base, params, { page: String(page) })}
      className={cn(classes, "hover:bg-secondary")}
    >
      {label}
    </Link>
  );
}
