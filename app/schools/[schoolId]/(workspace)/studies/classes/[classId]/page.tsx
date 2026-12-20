import { BookOpen, CalendarRange, NotebookPen, TableProperties, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { ResponsiveTable, type ResponsiveColumn } from "@/components/shared/responsive-table";
import { TermLinks } from "@/components/studies/marks/term-links";
import { ExpelledFromClassSection } from "@/components/students/expelled-from-class";
import { StatusBadge } from "@/components/shared/status-badge";
import { MARKING_PROGRESS_TONE } from "@/lib/status-tones";
import { Button } from "@/components/ui/button";
import { canUseFeature, requireSchoolAccess } from "@/lib/authz";
import { getFeature } from "@/lib/features";
import { formatNumber } from "@/lib/format";
import { testsSummary } from "@/lib/marks";
import { wordingFor } from "@/lib/wording";
import { listExpelledFromClass } from "@/lib/queries/discipline";
import {
  chooseTerm,
  findMarksClass,
  listClassTerms,
  listSubjectProgress,
  marksAccess,
  mayEnter,
  subjectProgress,
  termRoster,
  type SubjectProgress,
} from "@/lib/queries/marks";

export const metadata: Metadata = {
  title: getFeature("studies").name,
};

/** Where a subject's marking stands this term, in words and a tone. */
function progressOf(subject: SubjectProgress) {
  const progress = subjectProgress(subject);

  return { label: progress.label, tone: MARKING_PROGRESS_TONE[progress.state] };
}

/**
 * One class's marks for a term: each subject of its level with its teacher,
 * what it is out of, its tests and how many marks are in. Every member sees
 * it; each subject opens its mark sheet, where those who teach it (and
 * administrators, monitors and the DOS) enter marks.
 */
export default async function ClassMarksPage(
  props: PageProps<"/schools/[schoolId]/studies/classes/[classId]">,
) {
  const { schoolId, classId } = await props.params;
  const searchParams = await props.searchParams;
  const access = await requireSchoolAccess(schoolId);
  const { school } = access;
  const w = wordingFor(school);

  const physicalClass = await findMarksClass(school.id, classId);
  if (!physicalClass) notFound();

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const requested = typeof searchParams.term === "string" ? searchParams.term : undefined;
  const term = chooseTerm(terms, requested);

  const basePath = `/schools/${school.id}/studies/classes/${physicalClass.id}`;
  // A TVET level shows its trade after its RTQF level.
  const levelAndTrade = physicalClass.tradeName
    ? `${physicalClass.level} · ${physicalClass.tradeName}`
    : physicalClass.level;
  const breadcrumbs = (
    <Breadcrumbs
      items={[
        { label: school.name, href: `/schools/${school.id}` },
        { label: "Studies", href: `/schools/${school.id}/studies` },
        { label: physicalClass.name },
      ]}
    />
  );

  if (!term) {
    return (
      <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {breadcrumbs}
        <PageHeader title={`${physicalClass.name} marks`} />
        <EmptyState
          title="No terms in this academic year"
          description={`Marks are entered per term, and this ${w.class}'s academic year has none.`}
          Icon={CalendarRange}
        />
      </main>
    );
  }

  const roster = await termRoster(school.id, physicalClass.id, term);
  const [subjects, permission, expelled, disciplineOn] = await Promise.all([
    listSubjectProgress(
      school.id,
      physicalClass,
      term.id,
      roster.map((student) => student.id),
    ),
    marksAccess(access, physicalClass),
    listExpelledFromClass(school.id, physicalClass.id),
    canUseFeature(access, "discipline"),
  ]);
  // Undo expulsion: administrators and monitors, while Discipline is on.
  const canUndoExpulsion = access.role !== "STAFF" && disciplineOn;

  const termQuery = `?term=${encodeURIComponent(term.id)}`;

  // One definition for the desktop table and the phone cards (audit SD-11/12):
  // on a phone each subject is a card that opens its mark sheet, with nothing
  // hidden.
  const columns: ResponsiveColumn<SubjectProgress>[] = [
    {
      key: "subject",
      header: w.Subject,
      card: "title",
      cell: (subject) => (
        <>
          {subject.name}
          {subject.isActive ? null : (
            <span className="ml-2 text-xs font-normal text-muted-foreground">(switched off)</span>
          )}
          {mayEnter(permission, subject.id) ? null : <span className="sr-only"> (view only)</span>}
        </>
      ),
    },
    {
      key: "teacher",
      header: "Teacher",
      card: "meta",
      cell: (subject) => subject.teacher ?? <span className="text-muted-foreground">No teacher yet</span>,
    },
    {
      key: "outOf",
      header: "Out of",
      card: "detail",
      numeric: true,
      cell: (subject) => formatNumber(subject.sheet?.maxMarks ?? subject.maxMarks),
    },
    {
      key: "tests",
      header: "Tests",
      card: "meta",
      // Every kind, so a TVET module's formative and comprehensive count too.
      cell: (subject) =>
        (subject.sheet && testsSummary(subject.sheet.testKinds)) ?? (
          <span className="text-muted-foreground">No tests yet</span>
        ),
    },
    {
      key: "marksIn",
      header: "Marks in",
      card: "detail",
      numeric: true,
      cell: (subject) =>
        subject.sheet && subject.sheet.expected > 0 ? (
          `${formatNumber(subject.sheet.entered)} of ${formatNumber(subject.sheet.expected)}`
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      card: "badge",
      cell: (subject) => {
        const progress = progressOf(subject);
        return <StatusBadge tone={progress.tone}>{progress.label}</StatusBadge>;
      },
    },
  ];
  const complete = subjects.filter((subject) => progressOf(subject).label === "Complete").length;

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {breadcrumbs}

      <PageHeader
        title={`${physicalClass.name} marks`}
        description={`${levelAndTrade} · ${physicalClass.academicYearName} · ${term.name} · ${formatNumber(roster.length)} ${roster.length === 1 ? "student" : "students"}`}
        actions={
          <>
            <Button variant="outline" nativeButton={false} render={<Link href={`${basePath}/results${termQuery}`} />}>
              <Trophy /> Results
            </Button>
            <Button variant="outline" nativeButton={false} render={<Link href={`${basePath}/marksheet${termQuery}`} />}>
              <TableProperties /> Marksheet
            </Button>
            {/* Also reachable from Results; here so report-card words are one tap away (SD-15). */}
            <Button variant="outline" nativeButton={false} render={<Link href={`${basePath}/remarks${termQuery}`} />}>
              <NotebookPen /> Remarks
            </Button>
            {/* Who manages Studies only (2026-12-16); the route decides again. */}
            {subjects.length > 0 && permission.all ? (
              <DownloadMenu
                pdf={`${basePath}/export${termQuery}&format=pdf`}
                excel={`${basePath}/export${termQuery}`}
              />
            ) : null}
          </>
        }
      />

      <TermLinks basePath={basePath} terms={terms} activeId={term.id} />

      {subjects.length === 0 ? (
        <EmptyState
          title={`No ${w.subjects} in ${levelAndTrade} yet`}
          description={`${w.Subjects} are added on the ${w.level}'s page under Studies; each then gets a mark sheet here.`}
          Icon={BookOpen}
        />
      ) : (
        <section aria-labelledby="marks-subjects" className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="marks-subjects" className="text-lg font-semibold tracking-tight">
              {w.Subjects}
            </h2>
            <p className="text-sm text-muted-foreground tabular-nums">
              {formatNumber(complete)} of {formatNumber(subjects.length)} complete
            </p>
          </div>

          <ResponsiveTable
            label={`${w.Subjects} of ${physicalClass.name}, ${term.name}`}
            rows={subjects}
            columns={columns}
            rowKey={(subject) => subject.id}
            rowHref={(subject) => `${basePath}/subjects/${subject.id}${termQuery}`}
            className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
          />
        </section>
      )}

      <ExpelledFromClassSection
        students={expelled}
        className={physicalClass.name}
        studentHref={(studentId) => `/schools/${school.id}/discipline/students/${studentId}`}
        note="Left out of the marks, results and report cards from the term they were expelled in; earlier terms keep them."
        undoSchoolId={canUndoExpulsion ? school.id : null}
        wording={w}
      />
    </main>
  );
}
