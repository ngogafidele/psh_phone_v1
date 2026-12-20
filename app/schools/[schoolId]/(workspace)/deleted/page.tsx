import { Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmActionButton } from "@/components/shared/confirm-action-button";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { ResponsiveTable } from "@/components/shared/responsive-table";
import {
  restoreDisciplineRecordAction,
  restoreStaffMemberAction,
  restoreStudentAction,
} from "@/lib/actions/deletions";
import { requireSchoolAccess } from "@/lib/authz";
import { formatDate, formatDateTime } from "@/lib/format";
import { listDeleted } from "@/lib/queries/deleted";
import { cn } from "@/lib/utils";
import { wordingFor } from "@/lib/wording";

export const metadata: Metadata = {
  title: "Deleted",
};

/**
 * What System Monitors have deleted in this school, with Restore. Monitors
 * only: anyone else gets a 404, like any page they may not see. Reached from
 * the school's card on /system.
 */
export default async function DeletedPage(
  props: PageProps<"/schools/[schoolId]/deleted">,
) {
  const { schoolId } = await props.params;
  const { school, isMonitor } = await requireSchoolAccess(schoolId);
  const w = wordingFor(school);

  // Whatever view the monitor chose: this page has no admin or staff version.
  if (!isMonitor) {
    notFound();
  }

  const { students, staff, records } = await listDeleted(school.id);
  const deletedLine = (at: Date | null, by: { name: string } | null) =>
    `${at ? formatDateTime(at) : "—"}${by ? ` · ${by.name}` : ""}`;

  return (
    <main id="main" tabIndex={-1} className="space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Deleted" },
        ]}
      />

      <PageHeader
        title="Deleted"
        description="Students, staff and discipline records deleted by System Monitors. They are kept, and Restore brings one back."
        actions={
          students.length + staff.length + records.length > 0 ? (
            <DownloadMenu
              pdf={`/schools/${school.id}/deleted/export?format=pdf`}
              excel={`/schools/${school.id}/deleted/export`}
            />
          ) : null
        }
      />

      {students.length + staff.length + records.length === 0 ? (
        // One empty state, not three (SM-29).
        <EmptyState
          title="Nothing deleted"
          description="Students, staff and discipline records deleted at this school appear here, with Restore."
          Icon={Trash2}
        />
      ) : (
        <>
          <Section title="Students" count={students.length} empty="No deleted students.">
            <ResponsiveTable
              label="Deleted students"
              rows={students}
              rowKey={(student) => student.id}
              className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
              columns={[
                {
                  key: "student",
                  header: "Student",
                  card: "title",
                  cell: (student) => (
                    <>
                      {student.name}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {student.studentNumber}
                      </span>
                    </>
                  ),
                },
                {
                  key: "deleted",
                  header: "Deleted",
                  card: "meta",
                  className: "text-muted-foreground",
                  cell: (student) => deletedLine(student.deletedAt, student.deletedBy),
                },
                {
                  key: "restore",
                  header: <span className="sr-only">Restore</span>,
                  card: "actions",
                  className: "text-right",
                  cell: (student) => (
                    <ConfirmActionButton
                      kind="restore"
                      label="Restore"
                      title={`Restore ${student.name}?`}
                      description={`They come back to the student list and searches with their records and points. Their ${w.class} enrolment was ended when they were deleted, so they come back with no ${w.class}; place them in one from ${w.aClass} page.`}
                      confirmLabel="Restore student"
                      success={`${student.name} restored.`}
                      action={restoreStudentAction.bind(null, school.id, student.id)}
                    />
                  ),
                },
              ]}
            />
          </Section>

          <Section title="Staff" count={staff.length} empty="No deleted staff.">
            <ResponsiveTable
              label="Deleted staff"
              rows={staff}
              rowKey={(member) => member.id}
              className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
              columns={[
                {
                  key: "member",
                  header: "Staff member",
                  card: "title",
                  cell: (member) => (
                    <>
                      {member.name}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {member.staffNumber}
                      </span>
                    </>
                  ),
                },
                {
                  key: "deleted",
                  header: "Deleted",
                  card: "meta",
                  className: "text-muted-foreground",
                  cell: (member) => deletedLine(member.deletedAt, member.deletedBy),
                },
                {
                  key: "restore",
                  header: <span className="sr-only">Restore</span>,
                  card: "actions",
                  className: "text-right",
                  cell: (member) => (
                    <ConfirmActionButton
                      kind="restore"
                      label="Restore"
                      title={`Restore ${member.name}?`}
                      description={`They come back to the staff list.${
                        member.userId
                          ? " Their login gets its access to this school back, unless the account has been switched off or made a System Monitor. An account link revoked by the deletion is not reissued: reset their password from their profile if they still need to set one."
                          : ""
                      } Teaching posts ended by the deletion stay ended.`}
                      confirmLabel="Restore staff member"
                      success={`${member.name} restored.`}
                      action={restoreStaffMemberAction.bind(null, school.id, member.id)}
                    />
                  ),
                },
              ]}
            />
          </Section>

          <Section title="Discipline records" count={records.length} empty="No deleted discipline records.">
            <ResponsiveTable
              label="Deleted discipline records"
              rows={records}
              rowKey={(record) => record.id}
              className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
              columns={[
                {
                  key: "record",
                  header: "Record",
                  card: "title",
                  className: "whitespace-normal",
                  cell: (record) => (
                    <>
                      {record.violation.name}{" "}
                      <span
                        className={cn(
                          "font-semibold tabular-nums",
                          record.pointsDeducted > 0 ? "text-danger-strong" : "text-muted-foreground",
                        )}
                      >
                        {record.pointsDeducted > 0 ? `−${record.pointsDeducted}` : "0"}
                      </span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        {formatDate(record.occurredAt)} · {record.term.name}, {record.term.academicYear.name}
                      </span>
                    </>
                  ),
                },
                {
                  key: "student",
                  header: "Student",
                  card: "meta",
                  cell: (record) => (
                    <>
                      {record.student.name}
                      <span className="text-xs text-muted-foreground md:block">
                        {" "}
                        {record.student.studentNumber}
                        {record.student.deletedAt ? " · student deleted" : ""}
                      </span>
                    </>
                  ),
                },
                {
                  key: "deleted",
                  header: "Deleted",
                  card: "meta",
                  className: "text-muted-foreground",
                  cell: (record) => deletedLine(record.deletedAt, record.deletedBy),
                },
                {
                  key: "restore",
                  header: <span className="sr-only">Restore</span>,
                  card: "actions",
                  className: "text-right",
                  cell: (record) => (
                    <ConfirmActionButton
                      kind="restore"
                      label="Restore"
                      title={`Restore this ${record.violation.name} record?`}
                      description={`It goes back into ${record.student.name}'s history${
                        record.pointsDeducted > 0
                          ? ` and takes ${record.pointsDeducted} ${
                              record.pointsDeducted === 1 ? "point" : "points"
                            } off ${record.term.name} again`
                          : ", costing no points"
                      }.${
                        record.student.deletedAt
                          ? " The student is deleted too, so it counts only once they are restored."
                          : ""
                      }`}
                      confirmLabel="Restore record"
                      success="Record restored."
                      action={restoreDisciplineRecordAction.bind(null, school.id, record.id)}
                    />
                  ),
                },
              ]}
            />
          </Section>
        </>
      )}
    </main>
  );
}

function Section({
  title,
  count,
  empty,
  children,
}: {
  title: string;
  count: number;
  empty: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="text-lg font-semibold tracking-tight">
        {title}{" "}
        <span className="text-sm font-normal text-muted-foreground">({count})</span>
      </h2>
      {count === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : children}
    </section>
  );
}
