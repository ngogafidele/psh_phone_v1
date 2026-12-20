import { UserX } from "lucide-react";

import {
  ResponsiveTable,
  type ResponsiveColumn,
} from "@/components/shared/responsive-table";
import type { Wording } from "@/lib/wording";
import { UndoExpulsionButton } from "@/components/discipline/undo-expulsion-button";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDate } from "@/lib/format";
import type { ExpelledFromClass } from "@/lib/queries/discipline";

/**
 * The students expelled from a class (2026-11-28), shown below its roster on
 * the class's Students, Discipline and Studies pages. They are no longer
 * enrolled, so they count in none of the class's figures; this only keeps
 * them in sight. Nothing renders when there are none.
 */
export function ExpelledFromClassSection({
  students,
  className,
  studentHref,
  note,
  undoSchoolId = null,
  wording,
}: {
  students: ExpelledFromClass[];
  className: string;
  /** Where a row leads: the page about the student that fits this one. */
  studentHref: (studentId: string) => string;
  /** What they are left out of on this page. */
  note: string;
  /** Set for administrators and monitors: each row offers Undo expulsion. */
  undoSchoolId?: string | null;
  /** The school's words, for the Undo confirmation (TVET says "level"). */
  wording?: Wording;
}) {
  if (students.length === 0) {
    return null;
  }

  const columns: ResponsiveColumn<ExpelledFromClass>[] = [
    {
      key: "name",
      header: "Name",
      card: "title",
      className: "min-w-40 whitespace-normal",
      cell: (student) => student.name,
    },
    {
      key: "studentNumber",
      header: "Student ID",
      card: "meta",
      cell: (student) => <span className="font-mono text-xs">{student.studentNumber}</span>,
    },
    {
      key: "status",
      header: "Status",
      card: "badge",
      cell: () => (
        <StatusBadge tone="danger" icon={UserX}>
          Expelled
        </StatusBadge>
      ),
    },
    {
      key: "expelled",
      header: "Expelled",
      card: "meta",
      className: "text-muted-foreground",
      cell: (student) => `${formatDate(student.expelledAt)} · ${student.decision}`,
    },
    ...(undoSchoolId
      ? [
          {
            key: "undo",
            header: <span className="sr-only">Undo</span>,
            card: "actions" as const,
            cell: (student: ExpelledFromClass) => (
              <span className="md:flex md:justify-end">
                <UndoExpulsionButton
                  schoolId={undoSchoolId}
                  studentId={student.id}
                  studentName={student.name}
                  className={className}
                  wording={wording}
                />
              </span>
            ),
          },
        ]
      : []),
  ];

  return (
    <section aria-labelledby="expelled-from-class" className="space-y-3">
      <h2
        id="expelled-from-class"
        className="flex items-center gap-2 text-lg font-semibold tracking-tight"
      >
        <UserX className="size-5 text-danger-strong" aria-hidden />
        Expelled from {className}
        <span className="text-base font-normal text-muted-foreground tabular-nums">
          ({students.length})
        </span>
      </h2>
      <p className="text-sm text-muted-foreground">{note}</p>
      <ResponsiveTable
        label={`Students expelled from ${className}`}
        rows={students}
        columns={columns}
        rowKey={(student) => student.id}
        rowHref={(student) => studentHref(student.id)}
        className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
      />
    </section>
  );
}
