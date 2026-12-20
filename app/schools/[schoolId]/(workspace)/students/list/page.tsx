import { Users, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { AddStudentDialog } from "@/components/students/add-student-dialog";
import { ImportStudentsDialog } from "@/components/students/import-students-dialog";
import { RosterControls } from "@/components/students/roster-controls";
import { StudentTable } from "@/components/students/student-table";
import { Button } from "@/components/ui/button";
import { requireSchoolAccess } from "@/lib/authz";
import { formatNumber } from "@/lib/format";
import { Gender, SchoolRole, StudentStatus } from "@/lib/generated/prisma/enums";
import { isSeniorMember } from "@/lib/queries/staff";
import {
  getSchoolRoster,
  nextStudentNumber,
} from "@/lib/queries/students";
import { wordingFor } from "@/lib/wording";

export const metadata: Metadata = {
  title: "Students list",
};

type Params = PageProps<"/schools/[schoolId]/students/list">;

/** Narrows a raw search param to one of the allowed values, or undefined. */
function pick<T extends string>(
  value: string | string[] | undefined,
  allowed: readonly T[],
): T | undefined {
  const candidate = Array.isArray(value) ? value[0] : value;

  return allowed.includes(candidate as T) ? (candidate as T) : undefined;
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function StudentsListPage(props: Params) {
  const { schoolId } = await props.params;
  const searchParams = await props.searchParams;

  const access = await requireSchoolAccess(schoolId);
  const { school, role } = access;
  const w = wordingFor(school);
  // Ordinary staff do not call guardians.
  const canCall = await isSeniorMember(access);

  const search = first(searchParams.q);
  const gender = pick(searchParams.gender, Object.values(Gender));
  const status = pick(searchParams.status, Object.values(StudentStatus));
  const sort = pick(searchParams.sort, [
    "name",
    "studentNumber",
    "dateOfBirth",
  ] as const);
  const direction = pick(searchParams.direction, ["asc", "desc"] as const);
  const page = Number(first(searchParams.page) ?? "1");

  const [roster, suggestedNumber] = await Promise.all([
    getSchoolRoster(school.id, {
      search,
      gender,
      status,
      sort,
      direction,
      page: Number.isFinite(page) ? page : 1,
    }),
    nextStudentNumber(school.id),
  ]);

  const basePath = `/schools/${school.id}/students/list`;
  const filtersActive = Boolean(search || gender || status);

  // Registration needs no class, so this is offered unconditionally — a school
  // with no classes yet can still admit students and place them later.
  const addDialog = (
    <AddStudentDialog
      schoolId={school.id}
      nextStudentNumber={suggestedNumber}
      wording={w}
    />
  );

  // The download carries the current filters, so it is the list on screen
  // rather than whatever the unfiltered roster happens to be. Page number is
  // deliberately dropped: a PDF of page 2 of 3 is not a roster.
  const downloadParams = new URLSearchParams();

  for (const [key, value] of Object.entries({
    q: search,
    gender,
    status,
    sort,
    direction,
  })) {
    if (value) {
      downloadParams.set(key, value);
    }
  }

  const downloadQuery = downloadParams.toString();

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Students", href: `/schools/${school.id}/students` },
          { label: "List" },
        ]}
      />

      <PageHeader
        title="Students list"
        // While filtering, the count is of the matches, so it says so (SL-07).
        description={`Every student registered at this school, enrolled or not${
          roster.total > 0
            ? filtersActive
              ? ` · ${formatNumber(roster.total)} match`
              : ` · ${formatNumber(roster.total)} in total`
            : ""
        }.`}
        actions={
          <>
            {/* The main action first: on a phone it is the first, widest button. */}
            {addDialog}
            {/* System Monitors only. Offered even with no students: a new
                school is exactly who has a spreadsheet of them. The actions
                and the template route re-check the role. */}
            {role === "SYSTEM_MONITOR" ? (
              <ImportStudentsDialog schoolId={school.id} wording={w} />
            ) : null}
            {roster.total > 0 ? (
              <DownloadMenu
                pdf={`${basePath}/download${downloadQuery ? `?${downloadQuery}` : ""}`}
                excel={`${basePath}/export${downloadQuery ? `?${downloadQuery}` : ""}`}
              />
            ) : null}
          </>
        }
      />

      <RosterControls />

      {roster.total === 0 ? (
        filtersActive ? (
          <EmptyState
            title="No students match those filters"
            description="Try a different search term, or clear the filters to see every student."
            Icon={Users}
            action={
              <Button variant="outline" nativeButton={false} render={<Link href={basePath} />}>
                <X /> Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="No students yet"
            description={`Register the school's first student. They can be placed in ${w.aClass} afterwards.`}
            Icon={Users}
            action={addDialog}
          />
        )
      ) : (
        <StudentTable
          roster={roster}
          schoolId={school.id}
          basePath={basePath}
          label="Students"
          showClass
          canEdit={role !== SchoolRole.STAFF}
          canCall={canCall}
          wording={w}
          params={{
            q: search,
            gender,
            status,
            sort,
            direction,
          }}
        />
      )}
    </main>
  );
}
