import { CalendarRange, CircleAlert, CircleCheck, MessageSquareText, Percent, TableProperties, Trophy, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { MarksAnalysisPanel } from "@/components/studies/marks/marks-analysis-panel";
import { ReportCardsMenu } from "@/components/studies/marks/report-cards-menu";
import { TermLinks } from "@/components/studies/marks/term-links";
import { TurnedLabel } from "@/components/studies/marks/turned-label";
import { YearResultsTable } from "@/components/studies/marks/year-results-table";
import { ExpelledFromClassSection } from "@/components/students/expelled-from-class";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { canUseFeature, requireSchoolAccess } from "@/lib/authz";
import { getFeature } from "@/lib/features";
import { formatNumber } from "@/lib/format";
import { roundMark } from "@/lib/marks";
import { wordingFor } from "@/lib/wording";
import { listExpelledFromClass } from "@/lib/queries/discipline";
import { chooseTerm, findMarksClass, getClassResults, isTvetClass, listClassTerms, termRoster } from "@/lib/queries/marks";
import { canManageStudies } from "@/lib/queries/staff";
import { termResultsAnalysis, yearResultsAnalysis } from "@/lib/queries/results-analysis";
import { getClassYear, getPassLines, loadTerms } from "@/lib/queries/tvet";

export const metadata: Metadata = {
  title: getFeature("studies").name,
};

/**
 * A class's results for a term: each student's total in every subject, their
 * term total, percentage and position. Worked out from the marks on every
 * visit (`getClassResults`); a student is placed only once every subject has
 * a complete result for them. Every member sees it.
 *
 * A TVET level counts only the modules with tests this term, lists the rest,
 * and adds the whole year (`?view=year`): annual averages, re-assessments and
 * decisions, the year % and the annual position (`getClassYear`).
 */
export default async function ClassResultsPage(
  props: PageProps<"/schools/[schoolId]/studies/classes/[classId]/results">,
) {
  const { schoolId, classId } = await props.params;
  const searchParams = await props.searchParams;
  const access = await requireSchoolAccess(schoolId);
  // Report cards and downloads are for who manages Studies (2026-12-16);
  // other staff see the results on screen. The routes decide again.
  const reports = await canManageStudies(access);
  const { school } = access;
  const w = wordingFor(school);

  const physicalClass = await findMarksClass(school.id, classId);
  if (!physicalClass) notFound();

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const requested = typeof searchParams.term === "string" ? searchParams.term : undefined;
  const term = chooseTerm(terms, requested);
  const tvet = isTvetClass(physicalClass);
  const showYear = tvet && searchParams.view === "year";

  const classPath = `/schools/${school.id}/studies/classes/${physicalClass.id}`;
  // A TVET level shows its trade after its RTQF level.
  const levelAndTrade = physicalClass.tradeName
    ? `${physicalClass.level} · ${physicalClass.tradeName}`
    : physicalClass.level;
  const breadcrumbs = (
    <Breadcrumbs
      items={[
        { label: school.name, href: `/schools/${school.id}` },
        { label: "Studies", href: `/schools/${school.id}/studies` },
        { label: physicalClass.name, href: term ? `${classPath}?term=${encodeURIComponent(term.id)}` : classPath },
        { label: "Results" },
      ]}
    />
  );
  const yearHref = tvet ? `${classPath}/results?view=year` : undefined;

  if (!term) {
    return (
      <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {breadcrumbs}
        <PageHeader title={`${physicalClass.name} results`} />
        <EmptyState
          title="No terms in this academic year"
          description={`Results are worked out per term, and this ${w.class}'s academic year has none.`}
          Icon={CalendarRange}
        />
      </main>
    );
  }

  if (showYear) {
    // Who manages Studies also sees the analysis (2026-12-16), which needs
    // every term; the year reads the same terms rather than again.
    const loaded = reports ? await loadTerms(school.id, physicalClass, terms) : null;
    const classYear = await getClassYear(school.id, physicalClass, terms, loaded ?? undefined);
    const assessed = classYear.modules.filter((module) => module.assessed);
    const placedYear = classYear.rows.filter((row) => row.position !== null);
    const yearAverage =
      placedYear.length > 0
        ? roundMark(placedYear.reduce((sum, row) => sum + row.year.percentage!, 0) / placedYear.length)
        : null;
    const withNyc = classYear.rows.filter((row) => row.notYetCompetent > 0).length;
    const current = terms.find((entry) => entry.isCurrent) ?? term;
    const analysis =
      loaded && classYear.rows.length > 0 && assessed.length > 0
        ? yearResultsAnalysis({ classYear, loaded, subjectWord: w.subject })
        : null;

    return (
      <main id="main" tabIndex={-1} data-print-page="wide" className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {breadcrumbs}

        <PageHeader
          title={`${physicalClass.name} results`}
          description={`${levelAndTrade} · ${physicalClass.academicYearName} · the year. Each ${w.subject}'s annual average is worked out from the terms it was assessed in; a learner is placed once every ${w.subject} is complete for them, and figures marked "so far" change as terms are marked.`}
          actions={
            classYear.rows.length > 0 && assessed.length > 0 ? (
              <>
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<Link href={`${classPath}/marksheet?term=annual`} />}
                >
                  <TableProperties /> Marksheet
                </Button>
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<Link href={`${classPath}/remarks?term=${encodeURIComponent(current.id)}`} />}
                >
                  <MessageSquareText /> Remarks
                </Button>
                {reports ? (
                  <DownloadMenu
                    pdf={`${classPath}/results/export?view=year&format=pdf`}
                    excel={`${classPath}/results/export?view=year`}
                  />
                ) : null}
              </>
            ) : null
          }
        />

        <TermLinks basePath={`${classPath}/results`} terms={terms} activeId="year" yearHref={yearHref} />

        {classYear.rows.length === 0 ? (
          <EmptyState
            title={`No learners in this ${w.class} this year`}
            description={`Learners enrolled in the ${w.class} during the year appear here.`}
            Icon={Users}
          />
        ) : assessed.length === 0 ? (
          <EmptyState
            title={`No ${w.subject} has tests this year`}
            description={`A ${w.subject} counts in the year once its sheet has a test in one of the terms.`}
            Icon={Trophy}
          />
        ) : (
          <>
            <StatGrid>
              <StatCard label="Learners" value={formatNumber(classYear.rows.length)} Icon={Users} tone="primary" />
              <StatCard
                label="With complete results"
                value={`${formatNumber(placedYear.length)} of ${formatNumber(classYear.rows.length)}`}
                Icon={CircleCheck}
                tone={placedYear.length === classYear.rows.length ? "success" : "warning"}
              />
              <StatCard
                label={`${w.Class} average`}
                value={yearAverage === null ? "—" : `${formatNumber(yearAverage)}%`}
                Icon={Percent}
                tone="info"
              />
              <StatCard
                label="Not yet competent in a module"
                value={formatNumber(withNyc)}
                Icon={CircleAlert}
                tone={withNyc > 0 ? "warning" : "success"}
              />
            </StatGrid>

            <p className="text-sm text-muted-foreground">
              Pass lines: complementary {classYear.passLines.lines.complementary}%, general{" "}
              {classYear.passLines.lines.general}%, specific {classYear.passLines.lines.specific}%. A learner below
              the line is Not Yet Competent (NYC) unless their re-assessment, entered on the {w.subject}&apos;s page,
              reaches it.
            </p>

            <YearResultsTable
              classYear={classYear}
              caption={`Results of ${physicalClass.name}, ${physicalClass.academicYearName}`}
              moduleHref={(moduleId) => `${classPath}/subjects/${moduleId}?term=${encodeURIComponent(current.id)}`}
            />

            {analysis ? (
              <MarksAnalysisPanel
                analysis={analysis}
                description={`${physicalClass.name}, ${physicalClass.academicYearName}: worked out from the marks each time the page opens.`}
              />
            ) : null}
          </>
        )}
      </main>
    );
  }

  // Who manages Studies also sees the analysis (2026-12-16): it needs every
  // term of the year, and this term's results come from the same reading.
  const [loaded, passLines, expelled, disciplineOn] = await Promise.all([
    reports ? loadTerms(school.id, physicalClass, terms) : null,
    reports && tvet ? getPassLines(school.id, physicalClass.academicYearId) : null,
    listExpelledFromClass(school.id, physicalClass.id),
    canUseFeature(access, "discipline"),
  ]);
  // Undo expulsion: administrators and monitors, while Discipline is on.
  const canUndoExpulsion = access.role !== "STAFF" && disciplineOn;
  const own = loaded?.find((entry) => entry.term.id === term.id) ?? null;
  const roster = own ? own.roster : await termRoster(school.id, physicalClass.id, term);
  const results = own ? own.results : await getClassResults(school.id, physicalClass, term.id, roster);

  const placed = results.rows.filter((row) => row.position !== null);
  const average =
    placed.length > 0
      ? roundMark(placed.reduce((sum, row) => sum + row.term.percentage!, 0) / placed.length)
      : null;
  // A TVET term counts only the modules with tests; the rest are listed below.
  const shown = tvet ? results.subjects.filter((subject) => subject.assessed) : results.subjects;
  const notAssessed = tvet ? results.subjects.filter((subject) => !subject.assessed) : [];
  const possible = shown.reduce((sum, subject) => sum + subject.maxMarks, 0);
  // Placed first by position; then everyone else by name, as the roster is.
  const ordered = [...results.rows].sort(
    (a, b) => (a.position ?? Infinity) - (b.position ?? Infinity),
  );
  const analysis =
    loaded && roster.length > 0 && shown.length > 0
      ? termResultsAnalysis({ results, tvet, passLines: passLines?.lines ?? null, loaded, subjectWord: w.subject })
      : null;

  return (
    // Printed landscape: a row of subjects does not fit a portrait A4 (SD-40).
    <main id="main" tabIndex={-1} data-print-page="wide" className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {breadcrumbs}

      <PageHeader
        title={`${physicalClass.name} results`}
        description={`${levelAndTrade} · ${physicalClass.academicYearName} · ${term.name}. Worked out from the marks entered; a student is placed once every ${w.subject} is complete for them.`}
        actions={
          roster.length > 0 && results.subjects.length > 0 ? (
            <>
              {reports ? (
                <ReportCardsMenu
                  schoolId={school.id}
                  classId={physicalClass.id}
                  className={physicalClass.name}
                  terms={terms.map(({ id, name, isCurrent }) => ({ id, name, isCurrent }))}
                />
              ) : null}
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={`${classPath}/marksheet?term=${encodeURIComponent(term.id)}`} />}
              >
                <TableProperties /> Marksheet
              </Button>
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={`${classPath}/remarks?term=${encodeURIComponent(term.id)}`} />}
              >
                <MessageSquareText /> Remarks
              </Button>
              {reports ? (
                <DownloadMenu
                  pdf={`${classPath}/results/export?term=${encodeURIComponent(term.id)}&format=pdf`}
                  excel={`${classPath}/results/export?term=${encodeURIComponent(term.id)}`}
                />
              ) : null}
            </>
          ) : null
        }
      />

      <TermLinks basePath={`${classPath}/results`} terms={terms} activeId={term.id} yearHref={yearHref} />

      {roster.length === 0 ? (
        <EmptyState
          title={`No students in this ${w.class} this term`}
          description={`Students enrolled in the ${w.class} during the term appear here.`}
          Icon={Users}
        />
      ) : results.subjects.length === 0 ? (
        <EmptyState
          title={`No ${w.subjects} in ${levelAndTrade} yet`}
          description={`${w.Subjects} are added on the ${w.level}'s page under Studies.`}
          Icon={Trophy}
        />
      ) : shown.length === 0 ? (
        <EmptyState
          title={`No ${w.subject} has tests this term`}
          description={`A ${w.subject} counts in a term once its sheet has a test; add one from the ${w.subject}'s page.`}
          Icon={Trophy}
        />
      ) : (
        <>
          <StatGrid>
            <StatCard label="Students" value={formatNumber(roster.length)} Icon={Users} tone="primary" />
            <StatCard
              label="With complete results"
              value={`${formatNumber(placed.length)} of ${formatNumber(roster.length)}`}
              Icon={CircleCheck}
              tone={placed.length === roster.length ? "success" : "warning"}
            />
            <StatCard
              label={`${w.Class} average`}
              value={average === null ? "—" : `${formatNumber(average)}%`}
              Icon={Percent}
              tone="info"
            />
          </StatGrid>

          {/* The name stays in view while the subjects scroll, and on a phone the
              position and % sit under it, so the key figures and the student are
              always on screen together (audit SD-38). */}
          <div className="overflow-hidden rounded-xl bg-card ring-1 ring-border">
            <Table
              aria-label={`Results of ${physicalClass.name}, ${term.name}`}
              containerClassName="max-h-[calc(100dvh-10rem)] overflow-auto overscroll-contain print:max-h-none"
              className="border-separate border-spacing-0"
            >
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="sticky top-0 z-20 hidden w-12 border-b border-border bg-card text-right md:table-cell">
                    Pos.
                  </TableHead>
                  <TableHead className="sticky top-0 left-0 z-30 w-[44vw] min-w-28 max-w-60 border-b border-r border-border bg-card shadow-[1px_0_0_var(--border)] md:w-auto md:min-w-48">
                    Student
                  </TableHead>
                  {shown.map((subject) => {
                    const link = (
                      <Link
                        href={`${classPath}/subjects/${subject.id}?term=${encodeURIComponent(term.id)}`}
                        className="rounded outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                        title={subject.gap ?? (tvet && subject.code ? `${subject.code} ${subject.name}` : undefined)}
                      >
                        {/* A TVET module's name, written vertically (2026-12-17). */}
                        {tvet ? subject.name : (subject.code ?? subject.name)}
                      </Link>
                    );
                    return (
                      <TableHead
                        key={subject.id}
                        className={
                          tvet
                            ? "sticky top-0 z-20 h-auto border-b border-border bg-card py-1.5 text-center align-bottom"
                            : "sticky top-0 z-20 border-b border-border bg-card text-right align-bottom"
                        }
                      >
                        {tvet ? <TurnedLabel>{link}</TurnedLabel> : link}
                        <span className="block text-xs font-normal text-muted-foreground">
                          / {formatNumber(subject.maxMarks)}
                        </span>
                      </TableHead>
                    );
                  })}
                  <TableHead className="sticky top-0 z-20 border-b border-border bg-muted text-right align-bottom">
                    Total
                    <span className="block text-xs font-normal text-muted-foreground">/ {formatNumber(possible)}</span>
                  </TableHead>
                  <TableHead className="sticky top-0 z-20 border-b border-border bg-muted text-right align-bottom">%</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ordered.map((row) => (
                  <TableRow key={row.student.id} className="hover:bg-transparent">
                    <TableCell className="hidden border-b border-border text-right font-semibold tabular-nums md:table-cell">
                      {row.position ?? <span className="font-normal text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="sticky left-0 z-10 w-[44vw] min-w-28 max-w-60 border-b border-r border-border bg-card whitespace-normal shadow-[1px_0_0_var(--border)] md:w-auto md:min-w-48">
                      <span className="block leading-snug font-medium break-words">{row.student.name}</span>
                      {/* Phones: the figures that matter, under the name. */}
                      <span className="block text-sm font-semibold tabular-nums md:hidden">
                        {row.term.percentage === null ? (
                          <span className="font-normal text-muted-foreground">Not complete</span>
                        ) : (
                          <>
                            {formatNumber(row.term.percentage)}%
                            {row.position ? (
                              <span className="font-normal text-muted-foreground"> · Pos. {formatNumber(row.position)}</span>
                            ) : null}
                          </>
                        )}
                      </span>
                      <span className="block text-xs font-medium text-muted-foreground">
                        <span className="hidden font-mono font-normal md:inline">{row.student.studentNumber}</span>
                        {row.term.incomplete > 0 ? (
                          <span className="md:before:content-['_·_']">
                            {formatNumber(row.term.incomplete)} {row.term.incomplete === 1 ? w.subject : w.subjects} incomplete
                          </span>
                        ) : null}
                      </span>
                    </TableCell>
                    {shown.map((subject) => {
                      const result = row.results[subject.id];

                      return (
                        <TableCell key={subject.id} className="border-b border-border text-right tabular-nums">
                          {result?.total != null ? (
                            formatNumber(result.total)
                          ) : (
                            // Why it is empty, in words a touch screen can show (SD-39).
                            <span className="text-xs font-medium text-muted-foreground">
                              {result ? `${formatNumber(result.missing)} missing` : "No tests"}
                            </span>
                          )}
                        </TableCell>
                      );
                    })}
                    <TableCell className="border-b border-border bg-muted/60 text-right font-semibold tabular-nums">
                      {row.term.total === null ? <span className="font-normal text-muted-foreground">—</span> : formatNumber(row.term.total)}
                    </TableCell>
                    <TableCell className="border-b border-border bg-muted/60 text-right font-semibold tabular-nums">
                      {row.term.percentage === null ? (
                        <span className="font-normal text-muted-foreground">—</span>
                      ) : (
                        `${formatNumber(row.term.percentage)}%`
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {notAssessed.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">No tests this term, so not counted:</span>{" "}
              {notAssessed.map((subject, index) => (
                <span key={subject.id}>
                  {index > 0 ? ", " : null}
                  <Link
                    href={`${classPath}/subjects/${subject.id}?term=${encodeURIComponent(term.id)}`}
                    className="rounded underline-offset-2 outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {subject.code ? `${subject.code} ${subject.name}` : subject.name}
                  </Link>
                </span>
              ))}
              .
            </p>
          ) : null}

          {analysis ? (
            <MarksAnalysisPanel
              analysis={analysis}
              description={`${physicalClass.name}, ${term.name}: worked out from the marks each time the page opens.`}
            />
          ) : null}
        </>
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
