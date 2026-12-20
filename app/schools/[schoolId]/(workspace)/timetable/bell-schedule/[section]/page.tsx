import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { Callout } from "@/components/shared/callout";
import { BellScheduleForm } from "@/components/timetable/bell-schedule-form";
import { requireSchoolAccess } from "@/lib/authz";
import { scheduleSectionFromKey } from "@/lib/bell-schedule";
import { canManageStudies } from "@/lib/queries/staff";
import { getBellSchedules } from "@/lib/queries/timetable";
import { wordingFor } from "@/lib/wording";

export const metadata: Metadata = {
  title: "Bell schedule",
};

const STARTING_NOTE = {
  "last-year": "Filled in from last year's bell schedule for this section. Nothing is saved until you press Save.",
  "other-section": "Filled in from another section's bell schedule this year. Nothing is saved until you press Save.",
  default: "Filled in with a typical day. Nothing is saved until you press Save.",
} as const;

/**
 * Edits one section's bell schedule for the current academic year. The DOS,
 * administrators and System Monitors (a monitor viewing the school as its
 * staff is still let in: the view is not a gate); anyone else, and a section
 * the school does not run, gets a 404. The action decides again on save.
 */
export default async function BellSchedulePage(
  props: PageProps<"/schools/[schoolId]/timetable/bell-schedule/[section]">,
) {
  const { schoolId, section: sectionKey } = await props.params;
  const access = await requireSchoolAccess(schoolId);
  const { school } = access;
  const target = scheduleSectionFromKey(sectionKey, school);

  if (!target || !(access.isMonitor || (await canManageStudies(access)))) {
    notFound();
  }

  const { academicYear, sections } = await getBellSchedules(school);
  const entry = sections.find((candidate) => candidate.key === target.key)!;
  const basePath = `/schools/${school.id}/timetable`;
  const title = sections.length > 1 ? `Bell schedule: ${target.label}` : "Bell schedule";

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Timetable", href: basePath },
          { label: sections.length > 1 ? target.label : "Bell schedule" },
        ]}
      />

      <PageHeader
        title={title}
        description={
          academicYear
            ? `For ${academicYear.name}. Times are worked out as you type; the preview shows each day.`
            : undefined
        }
      />

      {!academicYear ? (
        <Callout tone="info" title="No academic year yet">
          The bell schedule belongs to an academic year. It can be set once the school has one.
        </Callout>
      ) : (
        <>
          {entry.saved ? null : (
            <Callout tone="info">{STARTING_NOTE[entry.startingFrom]}</Callout>
          )}
          <BellScheduleForm
            schoolId={school.id}
            sectionKey={target.key}
            version={entry.saved?.version ?? null}
            plan={entry.saved?.plan ?? entry.starting}
            backHref={basePath}
            wording={wordingFor(school)}
          />
        </>
      )}
    </main>
  );
}
