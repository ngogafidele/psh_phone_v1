import { ArrowDown, ArrowUp, ArrowUpDown, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { CallGuardianButton } from "@/components/students/call-guardian-button";
import { DropStudentButton } from "@/components/students/drop-student-button";
import { EditStudentDialog } from "@/components/students/edit-student-dialog";
import { studentFormValues } from "@/components/students/student-form-values";
import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { STUDENT_STATUS_TONE, NOT_ENROLLED_TONE } from "@/lib/status-tones";
import { GENDER_LABELS, STUDENT_STATUS_LABELS } from "@/lib/format";
import type { Student } from "@/lib/generated/prisma/client";
import { normaliseRwandanPhone } from "@/lib/messaging/provider";
import { cn } from "@/lib/utils";
import type { Wording } from "@/lib/wording";

/**
 * Why SMS cannot reach this student's Parent 1, or null when it can. An import
 * lets a blank or mistyped number through, so the roster is where it shows.
 */
function parent1PhoneWarning(phone: string | null) {
  const trimmed = phone?.trim();
  if (!trimmed) return "No Parent 1 phone";
  if (normaliseRwandanPhone(trimmed) === null) return `Parent 1 phone "${trimmed}" is not a Rwandan mobile`;
  return null;
}

/**
 * The Parent 1 phone, or a warning badge in its place when SMS cannot reach it
 * (students-list.md). Shown on every screen size: on a phone it is the fact
 * people most often open the list for.
 */
export function Parent1PhoneCell({ phone }: { phone: string | null }) {
  const warning = parent1PhoneWarning(phone);

  if (warning) {
    return (
      <StatusBadge
        tone="warning"
        icon={TriangleAlert}
        // Long numbers wrap inside the card rather than push it sideways.
        className="h-auto min-h-6 py-0.5 whitespace-normal"
      >
        {warning}
      </StatusBadge>
    );
  }

  return <span className="tabular-nums">{phone?.trim()}</span>;
}

type SortKey = "name" | "studentNumber" | "dateOfBirth";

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
  const activeSort = (params.sort ?? "name") as SortKey;
  const direction = params.direction === "desc" ? "desc" : "asc";
  const active = activeSort === sortKey;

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

/**
 * Structural rather than `ClassRoster`, so the school-wide roster — whose rows
 * carry a class name — fits the same table. `className` is optional, which
 * keeps a plain `ClassRoster` assignable with no change at the call site.
 */
type Row = Student & { className?: string | null };

type RosterLike = {
  students: Row[];
  total: number;
  page: number;
  perPage: number;
  pageCount: number;
};

export function StudentTable({
  roster,
  schoolId,
  basePath,
  params,
  label,
  showClass = false,
  dropFromClass,
  canEdit = false,
  canCall = false,
  wording,
}: {
  roster: RosterLike;
  schoolId: string;
  basePath: string;
  params: Record<string, string | undefined>;
  /** Names the table for screen readers, e.g. "Students in S2 A". */
  label: string;
  /** Only worth a column away from a class page, where it is not a constant. */
  showClass?: boolean;
  /**
   * The class these rows sit in, when there is exactly one. Supplying it adds
   * a per-row remove control; the school-wide roster omits it, because "remove
   * from a class" needs a class to mean anything.
   */
  dropFromClass?: { id: string; name: string };
  /** Adds a per-row edit control. Pass only for administrators. */
  canEdit?: boolean;
  /**
   * Adds a per-row call-Parent-1 control. Pass only for administrators,
   * monitors and the head teacher (`isSeniorMember`); ordinary staff do not
   * call parents.
   */
  canCall?: boolean;
  wording: Wording;
}) {
  const { students, page, pageCount, total, perPage } = roster;
  const from = (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, total);
  const hasActions = canCall || Boolean(dropFromClass) || canEdit;

  const columns: ResponsiveColumn<Row>[] = [
    {
      key: "name",
      header: <SortLink label="Name" sortKey="name" base={basePath} params={params} />,
      ariaSort: ariaSort(params, "name"),
      cell: (student) => student.name,
      card: "title",
      className: "min-w-40 whitespace-normal",
    },
    {
      key: "studentNumber",
      header: <SortLink label="Student ID" sortKey="studentNumber" base={basePath} params={params} />,
      ariaSort: ariaSort(params, "studentNumber"),
      cell: (student) => <span className="font-mono text-xs">{student.studentNumber}</span>,
      card: "meta",
    },
    ...(showClass
      ? [
          {
            key: "class",
            header: wording.Class,
            cell: (student: Row) =>
              student.className ?? (
                // Not an error state: registration and enrolment are separate
                // steps, so "registered but unplaced" is a legitimate resting
                // state worth naming rather than leaving as an empty cell.
                <StatusBadge tone={NOT_ENROLLED_TONE}>Not enrolled</StatusBadge>
              ),
            card: "meta" as const,
          },
        ]
      : []),
    {
      key: "gender",
      header: "Gender",
      cell: (student) => (student.gender ? GENDER_LABELS[student.gender] : null),
      card: "meta",
    },
    {
      key: "parent1Phone",
      header: "Parent 1 phone",
      cell: (student) => <Parent1PhoneCell phone={student.parent1Phone} />,
      card: "detail",
      className: "whitespace-normal",
    },
    {
      key: "status",
      header: "Status",
      cell: (student) => (
        <StatusBadge tone={STUDENT_STATUS_TONE[student.status]}>
          {STUDENT_STATUS_LABELS[student.status]}
        </StatusBadge>
      ),
      card: "badge",
    },
    ...(hasActions
      ? [
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            headClassName: "w-px",
            card: "actions" as const,
            cell: (student: Row) => (
              // 8 px apart, 44 px each on touch (MASTER §6.1); Remove is red so
              // it can't be mistaken for Call.
              <div className="flex items-center gap-2 md:justify-end md:gap-1">
                {canCall ? (
                  <CallGuardianButton
                    phone={student.parent1Phone}
                    parentName={student.parent1Name}
                    studentName={student.name}
                  />
                ) : null}

                {canEdit ? (
                  <EditStudentDialog
                    trigger="icon"
                    schoolId={schoolId}
                    studentId={student.id}
                    studentNumber={student.studentNumber}
                    studentName={student.name}
                    values={studentFormValues(student)}
                    wording={wording}
                  />
                ) : null}

                {dropFromClass ? (
                  <DropStudentButton
                    schoolId={schoolId}
                    classId={dropFromClass.id}
                    className={dropFromClass.name}
                    studentId={student.id}
                    studentName={student.name}
                    wording={wording}
                  />
                ) : null}
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <ResponsiveTable
        label={label}
        rows={students}
        columns={columns}
        rowKey={(student) => student.id}
        rowHref={(student) => `/schools/${schoolId}/students/${student.id}`}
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
