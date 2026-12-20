import { Pencil, Users, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { ContextChip, PageHeader } from "@/components/layout/page-header";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { EnrollStudentDialog } from "@/components/students/enroll-student-dialog";
import { ExpelledFromClassSection } from "@/components/students/expelled-from-class";
import { ImportStudentsDialog } from "@/components/students/import-students-dialog";
import { ClassFormDialog } from "@/components/students/class-form-dialog";
import { DeleteClassDialog } from "@/components/students/delete-class-dialog";
import { RosterControls } from "@/components/students/roster-controls";
import { StudentTable } from "@/components/students/student-table";
import { Button } from "@/components/ui/button";
import { levelsForSchool } from "@/lib/academic-levels";
import { canUseFeature, requireSchoolAccess } from "@/lib/authz";
import { isDeletableYear } from "@/lib/class-delete";
import { formatNumber, SECTION_LABELS } from "@/lib/format";
import { Gender, SchoolRole, StudentStatus } from "@/lib/generated/prisma/enums";
import { getAcademicContext, listAcademicYears } from "@/lib/queries/academic";
import { listExpelledFromClass } from "@/lib/queries/discipline";
import { isSeniorMember } from "@/lib/queries/staff";
import {
  findClassInSchool,
  getClassRoster,
  listStudentsOutsideClass,
} from "@/lib/queries/students";
import { listTradeOptions } from "@/lib/queries/studies";
import { wordingFor } from "@/lib/wording";

type Params = PageProps<"/schools/[schoolId]/students/classes/[classId]">;

export async function generateMetadata(props: Params): Promise<Metadata> {
  const { schoolId, classId } = await props.params;
  const { school } = await requireSchoolAccess(schoolId);
  const physicalClass = await findClassInSchool(school.id, classId);

  return { title: physicalClass?.name ?? wordingFor(school).Class };
}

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

export default async function ClassPage(props: Params) {
  const { schoolId, classId } = await props.params;
  const searchParams = await props.searchParams;

  const access = await requireSchoolAccess(schoolId);
  const { school } = access;
  const w = wordingFor(school);
  // Ordinary staff do not call guardians.
  const canCall = await isSeniorMember(access);

  // Scoped to the school: another school's classId is simply not found.
  const physicalClass = await findClassInSchool(school.id, classId);

  if (!physicalClass) {
    notFound();
  }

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

  const [roster, existingStudents, academicYears, expelled, disciplineOn, academicContext] = await Promise.all([
    getClassRoster(school.id, physicalClass.id, {
      search,
      gender,
      status,
      sort,
      direction,
      page: Number.isFinite(page) ? page : 1,
    }),
    listStudentsOutsideClass(school.id, physicalClass.id),
    listAcademicYears(school.id),
    // Expelled from this class (2026-11-28): shown below the roster, not in it.
    listExpelledFromClass(school.id, physicalClass.id),
    canUseFeature(access, "discipline"),
    getAcademicContext(school.id),
  ]);

  // Administrators and monitors delete a class of the current or a later year
  // (lib/class-delete.ts); the action re-checks both.
  const currentYear = academicContext.academicYear?.isCurrent ? academicContext.academicYear : null;
  const canDelete =
    access.role !== SchoolRole.STAFF && isDeletableYear(physicalClass.academicYear, currentYear);

  const basePath = `/schools/${school.id}/students/classes/${physicalClass.id}`;
  const filtersActive = Boolean(search || gender || status);

  // The download carries the current filters, so it is the roster on screen.
  // Page number is deliberately dropped: a PDF of page 2 of 3 is not a roster.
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

  // Unfiltered, the roster total is the class size. While filtering it is only
  // the matches, so "places filled" and "Full" are not shown then (Q1).
  const full =
    !filtersActive && roster.total >= physicalClass.capacity
      ? { count: roster.total, capacity: physicalClass.capacity }
      : undefined;

  const enrolDialog = (
    <EnrollStudentDialog
      schoolId={school.id}
      classId={physicalClass.id}
      className={physicalClass.name}
      students={existingStudents}
      full={full}
      wording={w}
    />
  );

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Students", href: `/schools/${school.id}/students` },
          { label: physicalClass.name },
        ]}
      />

      <PageHeader
        title={physicalClass.name}
        description={`${physicalClass.level} · ${physicalClass.academicYear.name} · ${
          filtersActive
            ? `${formatNumber(roster.total)} match`
            : `${formatNumber(roster.total)} of ${formatNumber(physicalClass.capacity)} places filled`
        }`}
        context={
          full || physicalClass.section ? (
            <>
              {full ? <StatusBadge tone="danger">Full</StatusBadge> : null}
              {physicalClass.section ? (
                <ContextChip>{SECTION_LABELS[physicalClass.section]}</ContextChip>
              ) : null}
            </>
          ) : undefined
        }
        actions={
          <>
            {/* The main action first: on a phone it is the first, widest button. */}
            {enrolDialog}
            <ClassFormDialog
              schoolId={school.id}
              levels={levelsForSchool(school)}
              academicYears={academicYears}
              existing={{
                id: physicalClass.id,
                name: physicalClass.name,
                level: physicalClass.level,
                capacity: physicalClass.capacity,
                academicYearId: physicalClass.academicYearId,
                trade: physicalClass.trade,
              }}
              trades={w.isTvet ? await listTradeOptions(school.id) : undefined}
              wording={w}
              trigger={
                <Button variant="outline">
                  <Pencil /> Edit {w.class}
                </Button>
              }
            />
            {canDelete ? (
              <DeleteClassDialog
                schoolId={school.id}
                classId={physicalClass.id}
                className={physicalClass.name}
                wording={w}
              />
            ) : null}
            {/* System Monitors only; the actions re-check the role. */}
            {access.role === "SYSTEM_MONITOR" ? (
              <ImportStudentsDialog
                schoolId={school.id}
                target={{ id: physicalClass.id, name: physicalClass.name }}
                wording={w}
              />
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
            description={`Try a different search term, or clear the filters to see the whole ${w.class}.`}
            Icon={Users}
            action={
              <Button variant="outline" nativeButton={false} render={<Link href={basePath} />}>
                <X /> Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            title={`No students in this ${w.class} yet`}
            description="Enrol a student who is already registered at this school. New students are registered on the students list."
            Icon={Users}
            action={enrolDialog}
          />
        )
      ) : (
        <StudentTable
          roster={roster}
          schoolId={school.id}
          basePath={basePath}
          label={`Students in ${physicalClass.name}`}
          dropFromClass={{ id: physicalClass.id, name: physicalClass.name }}
          canEdit={access.role !== SchoolRole.STAFF}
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

      <ExpelledFromClassSection
        students={expelled}
        className={physicalClass.name}
        studentHref={(studentId) => `/schools/${school.id}/students/${studentId}`}
        note={`No longer enrolled: they take no place in the ${w.class} and are left out of its counts and filters. Their records stay.`}
        // Administrators and monitors, while the school uses Discipline.
        undoSchoolId={access.role !== SchoolRole.STAFF && disciplineOn ? school.id : null}
        wording={w}
      />
    </main>
  );
}
