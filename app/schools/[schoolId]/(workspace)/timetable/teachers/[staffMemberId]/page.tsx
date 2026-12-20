import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { Callout } from "@/components/shared/callout";
import { DownloadMenu } from "@/components/shared/download-menu";
import { TeacherWeek } from "@/components/timetable/teacher-week";
import { requireSchoolAccess } from "@/lib/authz";
import { formatDate } from "@/lib/format";
import { StaffStatus } from "@/lib/generated/prisma/enums";
import { canManageStudies, findOwnStaffMember } from "@/lib/queries/staff";
import { getTeacherLeave, getTeacherTimetable } from "@/lib/queries/timetable";
import { formatHours, weeklyMinutes } from "@/lib/timetable";

export const metadata: Metadata = {
  title: "Teacher timetable",
};

/**
 * One teacher's week this academic year (Timetable, stage 3, 2026-12-06):
 * each day's lessons by time, across every class and section they teach.
 * Every member views, as the class timetables already show who teaches what.
 * Leave is shown only to the teacher themself and to those who arrange cover
 * (the DOS, administrators, monitors), and only its dates, never its type or
 * reason. Another school's staff member, or a deleted one, is a 404.
 */
export default async function TeacherTimetablePage(
  props: PageProps<"/schools/[schoolId]/timetable/teachers/[staffMemberId]">,
) {
  const { schoolId, staffMemberId } = await props.params;
  const access = await requireSchoolAccess(schoolId);
  const { school } = access;

  const [data, manages, own] = await Promise.all([
    getTeacherTimetable(school.id, staffMemberId),
    canManageStudies(access),
    findOwnStaffMember(school.id, access.user.id),
  ]);

  if (!data) {
    notFound();
  }

  const isSelf = own?.id === data.teacher.id;
  const seesLeave = manages || isSelf;
  const leave = seesLeave ? await getTeacherLeave(school.id, data.teacher.id, data.lessons) : [];
  const basePath = `/schools/${school.id}/timetable`;
  const exportPath = `${basePath}/teachers/${data.teacher.id}/export`;
  const count = data.lessons.length;

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Timetable", href: basePath },
          { label: data.teacher.name },
        ]}
      />

      <PageHeader
        title={isSelf ? "Your timetable" : `${data.teacher.name} timetable`}
        description={[
          isSelf ? data.teacher.name : null,
          data.teacher.position,
          data.academicYear?.name,
          count === 0
            ? "No lessons"
            : `${count} ${count === 1 ? "lesson" : "lessons"} a week, ${formatHours(weeklyMinutes(data.lessons))} of teaching`,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          data.academicYear ? <DownloadMenu pdf={`${exportPath}?format=pdf`} excel={exportPath} /> : null
        }
      />

      {seesLeave && data.teacher.status === StaffStatus.ON_LEAVE ? (
        <Callout tone="warning" title={isSelf ? "You are marked On leave" : "Marked On leave"}>
          {isSelf ? "Your staff record says you are on leave" : "Their staff record says they are on leave"}
          {count === 0
            ? "."
            : `: ${isSelf ? "your" : "their"} ${count} ${count === 1 ? "lesson" : "lessons"} a week need someone else.`}
        </Callout>
      ) : null}

      {leave.map((entry) => (
        <Callout key={entry.id} tone="warning" title={`On leave ${formatDate(entry.startDate)} – ${formatDate(entry.endDate)}`}>
          {entry.lessons === 0
            ? "No lessons fall in it."
            : `${entry.lessons} ${entry.lessons === 1 ? "lesson falls" : "lessons fall"} in it from today and ${entry.lessons === 1 ? "needs" : "need"} someone else. School holidays are counted too.`}
        </Callout>
      ))}

      {!data.academicYear ? (
        <Callout tone="info" title="No academic year yet">
          Lessons belong to an academic year. They can be placed once the school has one.
        </Callout>
      ) : (
        <TeacherWeek schoolId={school.id} lessons={data.lessons} />
      )}
    </main>
  );
}
