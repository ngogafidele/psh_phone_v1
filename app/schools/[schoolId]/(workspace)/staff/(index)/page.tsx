import { Briefcase, CalendarOff, GraduationCap, Wrench, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { AddStaffDialog } from "@/components/staff/add-staff-dialog";
import { StaffFilters } from "@/components/staff/staff-filters";
import { StaffTable } from "@/components/staff/staff-table";
import { Button } from "@/components/ui/button";
import { requireSchoolAccess } from "@/lib/authz";
import { formatNumber, positionLabelsFor } from "@/lib/format";
import { wordingFor } from "@/lib/wording";
import {
  EmploymentType,
  SchoolRole,
  StaffPosition,
  StaffStatus,
} from "@/lib/generated/prisma/enums";
import {
  getStaffDirectory,
  getStaffOverview,
  getStaffVisibility,
  nextStaffNumber,
} from "@/lib/queries/staff";

export const metadata: Metadata = {
  title: "Staff",
};

type Params = PageProps<"/schools/[schoolId]/staff">;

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

export default async function StaffPage(props: Params) {
  const { schoolId } = await props.params;
  const searchParams = await props.searchParams;

  // Every member sees the list. Opening a profile is for administrators and
  // the head teacher; other staff can open only their own.
  const access = await requireSchoolAccess(schoolId);
  const { school, role } = access;
  const visibility = await getStaffVisibility(access);

  // Adding staff is administrative; the head teacher only reads.
  const canAdd = role !== SchoolRole.STAFF;

  const search = first(searchParams.q);
  const position = pick(searchParams.position, Object.values(StaffPosition));
  const employmentType = pick(
    searchParams.employment,
    Object.values(EmploymentType),
  );
  const status = pick(searchParams.status, Object.values(StaffStatus));
  const sort = pick(searchParams.sort, [
    "name",
    "staffNumber",
    "position",
    "hireDate",
  ] as const);
  const direction = pick(searchParams.direction, ["asc", "desc"] as const);
  const page = Number(first(searchParams.page) ?? "1");

  const [overview, directory, suggestedNumber] = await Promise.all([
    getStaffOverview(school.id),
    getStaffDirectory(school.id, {
      search,
      position,
      employmentType,
      status,
      sort,
      direction,
      page: Number.isFinite(page) ? page : 1,
    }),
    canAdd ? nextStaffNumber(school.id) : Promise.resolve(null),
  ]);

  const basePath = `/schools/${school.id}/staff`;
  const filtersActive = Boolean(search || position || employmentType || status);

  // The export carries the current filters, under the same parameter names
  // this page reads; the page number is dropped — the file is the whole list.
  const exportParams = new URLSearchParams();

  for (const [key, value] of Object.entries({
    q: search,
    position,
    employment: employmentType,
    status,
    sort,
    direction,
  })) {
    if (value) {
      exportParams.set(key, value);
    }
  }

  const exportQuery = exportParams.toString();

  // A TVET school's head teacher is its School Manager (2026-12-16).
  const positionLabels = positionLabelsFor(wordingFor(school));

  const addDialog = suggestedNumber ? (
    <AddStaffDialog
      schoolId={school.id}
      nextStaffNumber={suggestedNumber}
      viewer={role === "SYSTEM_MONITOR" ? "monitor" : "school"}
      positionLabels={positionLabels}
    />
  ) : null;

  return (
    <main id="main" tabIndex={-1} className="space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Staff" },
        ]}
      />

      <PageHeader
        title="Staff"
        description="Teaching and administrative staff at this school, their posts and their employment details."
        actions={
          <>
            {/* The main action first: on a phone it is the first, widest button. */}
            {addDialog}
            {/* The export stays with those who can open every profile. */}
            {directory.total > 0 && visibility.all ? (
              <DownloadMenu
                pdf={`${basePath}/export?${exportQuery ? `${exportQuery}&` : ""}format=pdf`}
                excel={`${basePath}/export${exportQuery ? `?${exportQuery}` : ""}`}
              />
            ) : null}
          </>
        }
      />

      <StatGrid>
        <StatCard
          label="Total staff"
          value={formatNumber(overview.total)}
          hint="Excludes resigned and retired"
          Icon={Briefcase}
          tone="primary"
        />
        <StatCard
          label="Teaching"
          value={formatNumber(overview.teaching)}
          Icon={GraduationCap}
        />
        <StatCard
          label="Non-teaching"
          value={formatNumber(overview.nonTeaching)}
          Icon={Wrench}
        />
        <StatCard
          label="On leave"
          value={formatNumber(overview.onLeave)}
          Icon={CalendarOff}
          tone={overview.onLeave > 0 ? "warning" : "default"}
        />
      </StatGrid>

      <section aria-label="Staff directory" className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight">Directory</h2>
          <p className="text-sm text-muted-foreground">
            Everyone on record, including those who have left — the headcount
            above counts only current staff.
          </p>
        </div>

        <StaffFilters positionLabels={positionLabels} />

        {directory.total === 0 ? (
          filtersActive ? (
            <EmptyState
              title="No staff match those filters"
              description="Try a different search term, or clear the filters to see everyone."
              Icon={Briefcase}
              action={
                <Button variant="outline" nativeButton={false} render={<Link href={basePath} />}>
                  <X /> Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              title="No staff recorded yet"
              description="Staff records for this school will appear here once they are added."
              Icon={Briefcase}
              action={addDialog ?? undefined}
            />
          )
        ) : (
          <StaffTable
            directory={directory}
            schoolId={school.id}
            basePath={basePath}
            canOpenProfile={(id) => visibility.all || id === visibility.ownId}
            positionLabels={positionLabels}
            params={{
              q: search,
              position,
              employment: employmentType,
              status,
              sort,
              direction,
            }}
          />
        )}
      </section>
    </main>
  );
}
