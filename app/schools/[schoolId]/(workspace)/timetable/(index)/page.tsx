import { CalendarClock, CalendarDays, Pencil, School, TriangleAlert, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { Callout } from "@/components/shared/callout";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { DayTimeline } from "@/components/timetable/day-timeline";
import { Button } from "@/components/ui/button";
import { requireSchoolAccess } from "@/lib/authz";
import { dayEnd, formatMinute, weekdayRange, weekPatterns } from "@/lib/bell-schedule";
import { getFeature } from "@/lib/features";
import { formatDate, formatDateTime } from "@/lib/format";
import { canManageStudies, findOwnStaffMember } from "@/lib/queries/staff";
import {
  COVER_DAYS,
  getBellSchedules,
  getLeaveCover,
  listTimetableClasses,
  listTimetableTeachers,
} from "@/lib/queries/timetable";
import { formatHours } from "@/lib/timetable";
import { wordingFor } from "@/lib/wording";

export const metadata: Metadata = {
  title: getFeature("timetable").name,
};

/**
 * The school's bell schedules (Timetable, stage 1, 2026-12-06): one per
 * section it runs, for the current academic year, each day's periods and
 * breaks worked out from what was saved. Every member views; the DOS,
 * administrators and monitors are offered Edit (the edit page decides again).
 *
 * A section not saved yet shows no times at all, so a default the school
 * never chose is not mistaken for its schedule.
 *
 * Under them (stages 2–3): the year's classes and teachers, each opening its
 * week, with every class's or every teacher's week as one download; "Your
 * timetable" for a member who is on the staff list; and, for the DOS,
 * administrators and monitors only, the lessons that need cover because
 * their teacher is on leave.
 */
export default async function TimetablePage(
  props: PageProps<"/schools/[schoolId]/timetable">,
) {
  const { schoolId } = await props.params;
  const access = await requireSchoolAccess(schoolId);
  const { school } = access;
  const w = wordingFor(school);

  const [{ academicYear, sections }, canEdit, own] = await Promise.all([
    getBellSchedules(school),
    canManageStudies(access),
    findOwnStaffMember(school.id, access.user.id),
  ]);
  const [classes, teachers, cover] = academicYear
    ? await Promise.all([
        listTimetableClasses(school, academicYear.id),
        listTimetableTeachers(school.id, academicYear.id),
        // Leave is for those who arrange cover, not every member.
        canEdit ? getLeaveCover(school.id, academicYear.id) : null,
      ])
    : [[], [], null];
  const levels = [...new Set(classes.map((entry) => entry.level))];
  const ownEntry = own ? teachers.find((teacher) => teacher.id === own.id) : undefined;

  const basePath = `/schools/${school.id}/timetable`;

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Timetable" },
        ]}
      />

      <PageHeader
        title="Timetable"
        description={
          sections.length > 1
            ? "When each section's lessons and breaks fall. Each section has its own period length and day."
            : "When the school's lessons and breaks fall."
        }
        actions={
          ownEntry ? (
            <Button nativeButton={false} render={<Link href={`${basePath}/teachers/${ownEntry.id}`} />}>
              <CalendarDays /> Your timetable
            </Button>
          ) : null
        }
      />

      {cover && (cover.today.length > 0 || cover.coming.length > 0) ? (
        <section
          aria-labelledby="needs-cover"
          className="space-y-3 rounded-xl bg-warning-soft p-4 ring-1 ring-warning/25 sm:p-5"
        >
          <div>
            <h2 id="needs-cover" className="flex items-center gap-2 text-base font-semibold">
              <TriangleAlert aria-hidden className="size-4 text-warning-strong" />
              Lessons needing cover
            </h2>
            <p className="text-sm text-muted-foreground">
              Teachers on approved leave, or marked On leave, in the next {COVER_DAYS} days.
            </p>
          </div>

          {cover.today.length > 0 ? (
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold">Today</h3>
              <ul className="space-y-1">
                {cover.today.map((lesson) => (
                  <li key={lesson.id} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <span className="tabular-nums text-muted-foreground">
                      {formatMinute(lesson.startMinute)}–{formatMinute(lesson.endMinute)}
                    </span>
                    <Link
                      href={`${basePath}/classes/${lesson.classId}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {lesson.className}
                    </Link>
                    <span>{lesson.subjectName}</span>
                    <span className="text-muted-foreground">· {lesson.teacher.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {cover.coming.length > 0 ? (
            <div className="space-y-1.5">
              <h3 className="text-sm font-semibold">Away</h3>
              <ul className="space-y-1">
                {cover.coming.map((entry) => (
                  <li key={entry.key} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <Link
                      href={`${basePath}/teachers/${entry.teacher.id}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {entry.teacher.name}
                    </Link>
                    <span className="text-muted-foreground">
                      {entry.startDate && entry.endDate
                        ? `${formatDate(entry.startDate)} – ${formatDate(entry.endDate)}`
                        : "Marked On leave, no dates"}
                      {entry.awayToday ? " · away today" : ""}
                    </span>
                    <span>
                      {entry.lessons} {entry.lessons === 1 ? "lesson" : "lessons"}
                      {entry.startDate ? ` in the next ${COVER_DAYS} days` : " a week"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {!academicYear ? (
        <Callout tone="info" title="No academic year yet">
          The bell schedule belongs to an academic year. It can be set once the school has one.
        </Callout>
      ) : (
        <section aria-labelledby="bell-schedule" className="space-y-4">
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <h2 id="bell-schedule" className="text-base font-semibold tracking-tight md:text-lg">
                Bell schedule
              </h2>
              <p className="text-sm text-muted-foreground">
                Times are worked out from the period length, the start of the day and its breaks.
              </p>
            </div>
            <p className="text-sm text-muted-foreground">{academicYear.name}</p>
          </div>

          {sections.map((entry) => {
            const editHref = `${basePath}/bell-schedule/${entry.key}`;
            const plan = entry.saved?.plan;

            return (
              <article
                key={entry.key}
                aria-labelledby={`schedule-${entry.key}`}
                className="space-y-4 rounded-xl bg-card p-4 ring-1 ring-border sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 id={`schedule-${entry.key}`} className="text-base font-semibold">
                      {entry.label}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {plan
                        ? `${plan.periodMinutes}-minute periods · ${weekdayRange(plan.teachingDays)}`
                        : "Not set yet"}
                    </p>
                    {entry.saved ? (
                      <p className="text-xs text-muted-foreground">
                        Saved by {entry.saved.updatedByName}, {formatDateTime(entry.saved.updatedAt)}
                      </p>
                    ) : null}
                  </div>
                  {canEdit ? (
                    <Button
                      variant={plan ? "outline" : "default"}
                      size="sm"
                      nativeButton={false}
                      render={<Link href={editHref} />}
                    >
                      <Pencil /> {plan ? "Edit" : "Set up"}
                    </Button>
                  ) : null}
                </div>

                {plan ? (
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {weekPatterns(plan).map((pattern) => (
                      <div key={pattern.weekdays.join("-")} className="space-y-2">
                        <div className="flex items-baseline justify-between gap-2">
                          <h4 className="text-sm font-semibold">{weekdayRange(pattern.weekdays)}</h4>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {formatMinute(pattern.day.startMinute)}–
                            {formatMinute(dayEnd(plan.periodMinutes, pattern.day))} ·{" "}
                            {pattern.day.periods} {pattern.day.periods === 1 ? "period" : "periods"}
                            {pattern.usual ? "" : " · runs differently"}
                          </p>
                        </div>
                        <DayTimeline periodMinutes={plan.periodMinutes} day={pattern.day} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    title={`No bell schedule for ${entry.label} yet`}
                    description={
                      canEdit
                        ? "Set the period length, the start of the day and its breaks."
                        : "The school's administrators or the Director of Studies set it."
                    }
                    Icon={CalendarClock}
                  />
                )}
              </article>
            );
          })}
        </section>
      )}

      {academicYear ? (
        <section aria-labelledby="class-timetables" className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="class-timetables" className="text-base font-semibold tracking-tight md:text-lg">
                {w.Class} timetables
              </h2>
              <p className="text-sm text-muted-foreground">
                Each {w.class}&apos;s week: which {w.subject}, and which teacher, in every period.
              </p>
            </div>
            {classes.length > 0 ? (
              <DownloadMenu
                pdf={`${basePath}/classes/export?format=pdf`}
                excel={`${basePath}/classes/export`}
              />
            ) : null}
          </div>

          {classes.length === 0 ? (
            <EmptyState
              title={`No ${w.classes} this year yet`}
              description={`${w.Classes} are added under Students. Each one gets a timetable here.`}
              Icon={School}
            />
          ) : (
            <div className="space-y-4">
              {levels.map((level) => (
                <div key={level} className="space-y-2">
                  <h3 className="text-sm font-semibold">{level}</h3>
                  <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {classes
                      .filter((entry) => entry.level === level)
                      .map((entry) => (
                        <li key={entry.id}>
                          <Link
                            href={`${basePath}/classes/${entry.id}`}
                            className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-card px-3 py-2.5 ring-1 ring-border transition-colors outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className="min-w-0 truncate text-sm font-medium">{entry.name}</span>
                            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                              {entry.lessons === 0
                                ? "No lessons yet"
                                : `${entry.lessons} ${entry.lessons === 1 ? "lesson" : "lessons"}`}
                            </span>
                          </Link>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {academicYear ? (
        <section aria-labelledby="teacher-timetables" className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="teacher-timetables" className="text-base font-semibold tracking-tight md:text-lg">
                Teacher timetables
              </h2>
              <p className="text-sm text-muted-foreground">
                Each teacher&apos;s week across all their {w.classes}, worked out from the {w.class} timetables.
              </p>
            </div>
            {teachers.some((teacher) => teacher.lessons > 0) ? (
              <DownloadMenu
                pdf={`${basePath}/teachers/export?format=pdf`}
                excel={`${basePath}/teachers/export`}
              />
            ) : null}
          </div>

          {teachers.length === 0 ? (
            <EmptyState
              title="No teaching staff yet"
              description="Teachers are added under Staff. Each one gets a timetable here once they have lessons."
              Icon={Users}
            />
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {teachers.map((teacher) => (
                <li key={teacher.id}>
                  <Link
                    href={`${basePath}/teachers/${teacher.id}`}
                    className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-card px-3 py-2.5 ring-1 ring-border transition-colors outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{teacher.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{teacher.position}</span>
                    </span>
                    <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                      {teacher.lessons === 0
                        ? "No lessons yet"
                        : `${teacher.lessons} ${teacher.lessons === 1 ? "lesson" : "lessons"} · ${formatHours(teacher.minutes)}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </main>
  );
}
