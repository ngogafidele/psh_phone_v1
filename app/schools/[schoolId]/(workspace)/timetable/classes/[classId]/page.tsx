import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { Callout } from "@/components/shared/callout";
import { DownloadMenu } from "@/components/shared/download-menu";
import { ClassTimetableView } from "@/components/timetable/class-timetable";
import { requireSchoolAccess } from "@/lib/authz";
import { weekdayRange } from "@/lib/bell-schedule";
import { canManageStudies } from "@/lib/queries/staff";
import { getClassTimetable } from "@/lib/queries/timetable";
import { wordingFor } from "@/lib/wording";

export async function generateMetadata(
  props: PageProps<"/schools/[schoolId]/timetable/classes/[classId]">,
): Promise<Metadata> {
  const { schoolId } = await props.params;
  const { school } = await requireSchoolAccess(schoolId);

  return { title: `${wordingFor(school).Class} timetable` };
}

/**
 * One class's week (Timetable, stage 2, 2026-12-06): each teaching day of its
 * section's bell schedule, each period with its subject and teacher. Every
 * member views; the DOS, administrators and monitors place and change lessons
 * in the current academic year (the actions decide again). A class of
 * another school, or none, is a 404.
 */
export default async function ClassTimetablePage(
  props: PageProps<"/schools/[schoolId]/timetable/classes/[classId]">,
) {
  const { schoolId, classId } = await props.params;
  const access = await requireSchoolAccess(schoolId);
  const { school } = access;
  const w = wordingFor(school);

  const [data, manages] = await Promise.all([
    getClassTimetable(school, classId),
    canManageStudies(access),
  ]);

  if (!data) {
    notFound();
  }

  const basePath = `/schools/${school.id}/timetable`;
  const canEdit = manages && data.isCurrentYear && data.plan !== null;

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Timetable", href: basePath },
          { label: data.class.name },
        ]}
      />

      <PageHeader
        title={`${data.class.name} timetable`}
        description={[
          data.class.level,
          data.class.academicYearName,
          data.plan
            ? `${data.plan.periodMinutes}-minute periods, ${weekdayRange(data.plan.teachingDays)}`
            : null,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          data.plan ? (
            <DownloadMenu
              pdf={`${basePath}/classes/${data.class.id}/export?format=pdf`}
              excel={`${basePath}/classes/${data.class.id}/export`}
            />
          ) : null
        }
      />

      {!data.isCurrentYear ? (
        <Callout tone="info">
          This {w.class} belongs to {data.class.academicYearName}, not the current academic year. Its
          timetable can be viewed, not changed.
        </Callout>
      ) : null}

      {!data.section ? (
        <Callout tone="warning">
          No bell schedule covers {data.class.level}: the school no longer teaches this {w.level}.
        </Callout>
      ) : !data.plan ? (
        <Callout tone="info" title={`No ${data.section.label} bell schedule yet`}>
          The bell schedule decides when each period falls, so lessons can be placed once it is set.{" "}
          {manages ? (
            <Link
              href={`${basePath}/bell-schedule/${data.section.key}`}
              className="font-medium underline underline-offset-4"
            >
              Set it up
            </Link>
          ) : (
            "The school's administrators or the Director of Studies set it."
          )}
        </Callout>
      ) : (
        <ClassTimetableView schoolId={school.id} data={data} canEdit={canEdit} wording={w} />
      )}
    </main>
  );
}
