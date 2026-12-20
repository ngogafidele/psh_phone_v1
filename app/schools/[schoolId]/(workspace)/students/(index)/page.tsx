import { LayoutGrid, Plus, Settings, Users, UserSquare2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { ClassCard } from "@/components/students/class-card";
import { ClassFormDialog } from "@/components/students/class-form-dialog";
import { Button } from "@/components/ui/button";
import { levelsForSchool } from "@/lib/academic-levels";
import { requireSchoolAccess } from "@/lib/authz";
import { formatNumber } from "@/lib/format";
import { SchoolRole } from "@/lib/generated/prisma/enums";
import { getAcademicContext, listAcademicYears } from "@/lib/queries/academic";
import {
  getStudentOverview,
  listClassesWithCounts,
} from "@/lib/queries/students";
import { listTradeOptions } from "@/lib/queries/studies";
import { wordingFor } from "@/lib/wording";

export const metadata: Metadata = {
  title: "Students",
};

export default async function StudentsPage(
  props: PageProps<"/schools/[schoolId]/students">,
) {
  const { schoolId } = await props.params;
  const { school, role } = await requireSchoolAccess(schoolId);
  const w = wordingFor(school);

  const [overview, classes, { academicYear }, academicYears] = await Promise.all([
    getStudentOverview(school.id),
    listClassesWithCounts(school.id),
    getAcademicContext(school.id),
    listAcademicYears(school.id),
  ]);

  const createClass = (
    <ClassFormDialog
      schoolId={school.id}
      levels={levelsForSchool(school)}
      academicYears={academicYears}
      trades={w.isTvet ? await listTradeOptions(school.id) : undefined}
      wording={w}
      trigger={
        <Button>
          <Plus /> Create {w.class}
        </Button>
      }
    />
  );

  return (
    <main id="main" tabIndex={-1} className="space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Students" },
        ]}
      />

      <PageHeader
        title="Students"
        description={`Physical ${w.classes}, enrolment and individual student records for this school.`}
        actions={
          <>
            {/* The main action first: on a phone it is the first, widest button. */}
            {academicYears.length > 0 ? createClass : null}
            <Button
              variant="outline"
              // Rendered as an <a>, so Base UI needs telling it is not a button.
              nativeButton={false}
              render={<Link href={`/schools/${school.id}/students/list`} />}
            >
              <Users /> Students list
            </Button>
            <DownloadMenu
              pdf={`/schools/${school.id}/students/export?format=pdf`}
              excel={`/schools/${school.id}/students/export`}
            />
          </>
        }
      />

      <StatGrid>
        <StatCard
          label="Total Students"
          value={formatNumber(overview.total)}
          Icon={Users}
          tone="primary"
        />
        <StatCard label="Boys" value={formatNumber(overview.boys)} Icon={UserSquare2} />
        <StatCard label="Girls" value={formatNumber(overview.girls)} Icon={UserSquare2} />
        <StatCard
          label={w.Classes}
          value={formatNumber(overview.classes)}
          hint={academicYear ? `Academic year ${academicYear.name}` : undefined}
          Icon={LayoutGrid}
        />
      </StatGrid>

      <section aria-label={`Physical ${w.classes}`} className="space-y-4">
        <h2 className="text-lg font-semibold tracking-tight">
          Physical {w.classes}
        </h2>

        {academicYears.length === 0 ? (
          <EmptyState
            title="No academic year set up"
            description={`An academic year is needed before ${w.classes} can be created for this school.`}
            Icon={LayoutGrid}
            action={
              // Settings is for administrators and monitors, as in the sidebar.
              role !== SchoolRole.STAFF ? (
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<Link href={`/schools/${school.id}/settings`} />}
                >
                  <Settings /> Go to settings
                </Button>
              ) : undefined
            }
          />
        ) : classes.length === 0 ? (
          <EmptyState
            title={`No physical ${w.classes} yet`}
            description={`Create ${w.aClass} to start enrolling students.`}
            Icon={LayoutGrid}
            action={createClass}
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {classes.map((physicalClass) => (
              <li key={physicalClass.id} className="flex">
                <ClassCard
                  schoolId={school.id}
                  physicalClass={physicalClass}
                  academicYearName={academicYear?.name ?? null}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
