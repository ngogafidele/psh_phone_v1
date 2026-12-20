import { BookOpen, Pencil, Plus } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { ResponsiveTable, type ResponsiveColumn } from "@/components/shared/responsive-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { DeleteModuleDialog } from "@/components/studies/delete-module-dialog";
import { ModuleDialog } from "@/components/studies/module-dialog";
import { SubjectDialog } from "@/components/studies/subject-dialog";
import { SubjectStatusToggle } from "@/components/studies/subject-status-toggle";
import { Button } from "@/components/ui/button";
import { levelFromSlug } from "@/lib/academic-levels";
import { requireSchoolAccess } from "@/lib/authz";
import { getFeature } from "@/lib/features";
import { formatNumber } from "@/lib/format";
import { getAcademicContext } from "@/lib/queries/academic";
import { canManageStudies } from "@/lib/queries/staff";
import { MODULE_KIND_LABEL, teacherLines } from "@/lib/modules";
import { listLevelSubjects, listTeacherOptions, listTradeOptions } from "@/lib/queries/studies";
import { wordingFor } from "@/lib/wording";

export const metadata: Metadata = {
  title: getFeature("studies").name,
};

/**
 * One level's subjects (at a TVET school, one RTQF level's modules, grouped
 * by kind, each with its trade, credits and weight). Subjects are added here, each to this level only,
 * with an optional teacher for the whole level in the current academic year.
 * A level the school does not teach — or no level at all — is a 404, like any
 * other record outside the school.
 */
export default async function StudiesLevelPage(
  props: PageProps<"/schools/[schoolId]/studies/[level]">,
) {
  const { schoolId, level: slug } = await props.params;
  const access = await requireSchoolAccess(schoolId);
  const { school } = access;

  const level = levelFromSlug(slug, school);

  if (!level) {
    notFound();
  }

  const w = wordingFor(school);
  const { academicYear } = await getAcademicContext(school.id);
  const [subjects, canManage] = await Promise.all([
    listLevelSubjects(school.id, level, academicYear?.id ?? null),
    canManageStudies(access),
  ]);
  // Only those who manage subjects choose teachers and trades; nobody else
  // needs the lists.
  const [teachers, trades] = canManage
    ? await Promise.all([listTeacherOptions(school.id), w.isTvet ? listTradeOptions(school.id) : []])
    : [[], []];
  const yearName = academicYear?.name ?? null;

  const offered = subjects.filter((subject) => subject.isActive).length;

  const addTrigger = (
    <Button>
      <Plus /> Add {w.Subject}
    </Button>
  );
  const addButton = w.isTvet ? (
    <ModuleDialog
      schoolId={school.id}
      level={level}
      trades={trades}
      teachers={teachers}
      yearName={yearName}
      trigger={addTrigger}
    />
  ) : (
    <SubjectDialog
      schoolId={school.id}
      level={level}
      teachers={teachers}
      yearName={yearName}
      trigger={addTrigger}
    />
  );

  type Row = (typeof subjects)[number];
  // TVET's table is wide (ten columns, long titles and trades), so there its
  // text wraps rather than push the table past the screen.
  const wrapText = w.isTvet ? "min-w-40 whitespace-normal break-words" : undefined;
  const wrapHead = w.isTvet ? "whitespace-normal" : undefined;
  const columns: ResponsiveColumn<Row>[] = [
    { key: "name", header: w.Subject, card: "title", className: wrapText, cell: (subject) => subject.name },
    {
      key: "code",
      header: "Code",
      card: "meta",
      cell: (subject) =>
        subject.code ? <span className="font-mono text-xs">{subject.code}</span> : null,
    },
    ...(w.isTvet
      ? [
          {
            key: "trade",
            header: "Trade",
            card: "detail",
            className: "min-w-32 whitespace-normal break-words",
            cell: (subject: Row) =>
              subject.trade?.name ?? <span className="text-muted-foreground">Every trade</span>,
          } satisfies ResponsiveColumn<Row>,
          {
            key: "credits",
            header: "Credits",
            card: "detail",
            numeric: true,
            cell: (subject: Row) =>
              subject.credits === null ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                formatNumber(subject.credits)
              ),
          } satisfies ResponsiveColumn<Row>,
        ]
      : []),
    {
      key: "maxMarks",
      header: w.isTvet ? "Weight" : "Max marks",
      card: "detail",
      numeric: true,
      cell: (subject) => formatNumber(subject.maxMarks),
    },
    {
      key: "periodsPerWeek",
      header: "Periods a week",
      card: "detail",
      numeric: true,
      headClassName: wrapHead,
      cell: (subject) =>
        subject.periodsPerWeek === null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          formatNumber(subject.periodsPerWeek)
        ),
    },
    {
      key: "teacher",
      header: (
        <>
          Teacher
          {yearName ? <span className="font-normal text-muted-foreground"> · {yearName}</span> : null}
        </>
      ),
      cardLabel: "Teacher",
      card: "detail",
      className: w.isTvet ? "min-w-32 whitespace-normal break-words" : undefined,
      headClassName: wrapHead,
      cell: (subject) => {
        const lines = teacherLines(subject);
        if (lines.length === 0) return <span className="text-muted-foreground">No teacher yet</span>;
        return lines.map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ));
      },
    },
    {
      key: "posts",
      header: "Teaching posts",
      card: "detail",
      headClassName: wrapHead,
      numeric: true,
      cell: (subject) => formatNumber(subject.activeAssignments),
    },
    {
      key: "status",
      header: "Status",
      card: "badge",
      cell: (subject) => (
        <StatusBadge tone={subject.isActive ? "success" : "neutral"}>
          {subject.isActive ? "Offered" : "Switched off"}
        </StatusBadge>
      ),
    },
    ...(canManage
      ? [
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            card: "actions",
            className: "w-px whitespace-nowrap",
            cell: (subject: Row) => (
              // Words, not bare icons (audit SD-05).
              <div className="flex flex-wrap items-center gap-2">
                {w.isTvet ? (
                  <ModuleDialog
                    schoolId={school.id}
                    level={level}
                    existing={{
                      id: subject.id,
                      name: subject.name,
                      code: subject.code,
                      kind: subject.kind,
                      trade: subject.trade,
                      credits: subject.credits,
                      periodsPerWeek: subject.periodsPerWeek,
                      teacher: subject.teacher,
                      tradeTeachers: subject.tradeTeachers,
                    }}
                    trades={trades}
                    teachers={teachers}
                    yearName={yearName}
                    trigger={
                      <Button variant="outline" size="sm" aria-label={`Edit ${subject.name}`}>
                        <Pencil /> Edit
                      </Button>
                    }
                  />
                ) : (
                  <SubjectDialog
                    schoolId={school.id}
                    level={level}
                    existing={{
                      id: subject.id,
                      name: subject.name,
                      code: subject.code,
                      maxMarks: subject.maxMarks,
                      periodsPerWeek: subject.periodsPerWeek,
                      teacher: subject.teacher,
                    }}
                    teachers={teachers}
                    yearName={yearName}
                    trigger={
                      <Button variant="outline" size="sm" aria-label={`Edit ${subject.name}`}>
                        <Pencil /> Edit
                      </Button>
                    }
                  />
                )}
                <SubjectStatusToggle
                  schoolId={school.id}
                  subjectId={subject.id}
                  subjectName={subject.name}
                  isActive={subject.isActive}
                  activeAssignments={subject.activeAssignments}
                />
                {/* Modules only; the dialog refuses one with marks (lib/module-delete.ts). */}
                {w.isTvet ? (
                  <DeleteModuleDialog schoolId={school.id} subjectId={subject.id} moduleName={subject.name} />
                ) : null}
              </div>
            ),
          } satisfies ResponsiveColumn<Row>,
        ]
      : []),
  ];

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Studies", href: `/schools/${school.id}/studies` },
          { label: level },
        ]}
      />

      <PageHeader
        title={w.isTvet ? `RTQF ${level}` : level}
        description={
          subjects.length === 0
            ? `The ${w.subjects} taught in this ${w.level}.`
            : `${formatNumber(offered)} ${offered === 1 ? w.subject : w.subjects} offered in this ${w.level}.`
        }
        actions={
          <>
            {canManage ? addButton : null}
            {subjects.length > 0 ? (
              <DownloadMenu
                pdf={`/schools/${school.id}/studies/${slug}/export?format=pdf`}
                excel={`/schools/${school.id}/studies/${slug}/export`}
              />
            ) : null}
          </>
        }
      />

      {subjects.length === 0 ? (
        <EmptyState
          title={`No ${w.subjects} in ${level} yet`}
          description={
            canManage
              ? `Add the ${w.subjects} taught in this ${w.level}. Teaching posts on staff profiles are chosen from them.`
              : `A school administrator or the Director of Studies adds the ${w.subjects} of each ${w.level}.`
          }
          Icon={BookOpen}
          action={canManage ? addButton : undefined}
        />
      ) : w.isTvet ? (
        // Modules by kind, in the order listLevelSubjects gives: complementary,
        // general, specific, then any added before kinds existed.
        groupByKind(subjects).map(({ label, rows }) => (
          <section key={label} className="space-y-3" aria-label={label}>
            <h2 className="text-base font-semibold">{label}</h2>
            <ResponsiveTable
              label={`${label} of ${level}`}
              rows={rows}
              columns={columns}
              rowKey={(subject) => subject.id}
              rowClassName={(subject) => (subject.isActive ? undefined : "text-muted-foreground")}
              tableFrom="xl"
              className="xl:overflow-hidden xl:rounded-xl xl:bg-card xl:ring-1 xl:ring-border"
            />
          </section>
        ))
      ) : (
        <ResponsiveTable
          label={`Subjects of ${level}`}
          rows={subjects}
          columns={columns}
          rowKey={(subject) => subject.id}
          rowClassName={(subject) => (subject.isActive ? undefined : "text-muted-foreground")}
          className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
        />
      )}
    </main>
  );
}

/** Consecutive modules of one kind, as headed groups ("Specific modules"). */
function groupByKind<Row extends { kind: keyof typeof MODULE_KIND_LABEL | null }>(rows: Row[]) {
  const groups: { label: string; rows: Row[] }[] = [];
  for (const row of rows) {
    const label = row.kind ? `${MODULE_KIND_LABEL[row.kind]} modules` : "Modules with no kind yet";
    const last = groups.at(-1);
    if (last?.label === label) last.rows.push(row);
    else groups.push({ label, rows: [row] });
  }
  return groups;
}
