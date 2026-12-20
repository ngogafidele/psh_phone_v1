import { CalendarRange, ListCollapse, ListTree, Trophy, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { MarksheetTable } from "@/components/studies/marks/marksheet-table";
import { TermLinks } from "@/components/studies/marks/term-links";
import { Button } from "@/components/ui/button";
import { requireSchoolAccess } from "@/lib/authz";
import { getFeature } from "@/lib/features";
import { ANNUAL_MARKSHEET, DETAIL_ON, marksOnly } from "@/lib/marksheet";
import { wordingFor } from "@/lib/wording";
import { chooseTerm, findMarksClass, isTvetClass, listClassTerms } from "@/lib/queries/marks";
import { getMarksheet } from "@/lib/queries/marksheet";
import { canManageStudies } from "@/lib/queries/staff";

export const metadata: Metadata = {
  title: getFeature("studies").name,
};

/**
 * A class's marksheet (2026-12-15), every member viewing, read only: a term
 * (`?term=<id>`) or the year (`?term=annual`). By default each subject shows
 * only its mark (the term's total, or the year's; asked for by the user);
 * `?detail=1` adds the parts (CAT and exam; FA, IA and CA) or each term's
 * marks. The figures come from `getMarksheet`, which the Excel and PDF
 * download (`marksheet/export`) read too, with the same `detail`.
 */
export default async function ClassMarksheetPage(
  props: PageProps<"/schools/[schoolId]/studies/classes/[classId]/marksheet">,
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
  const showYear = requested === ANNUAL_MARKSHEET;
  // The year's view still needs a term: the current one, for its links.
  const term = chooseTerm(terms, showYear ? undefined : requested);
  const tvet = isTvetClass(physicalClass);

  const classPath = `/schools/${school.id}/studies/classes/${physicalClass.id}`;
  const levelAndTrade = physicalClass.tradeName
    ? `${physicalClass.level} · ${physicalClass.tradeName}`
    : physicalClass.level;
  const breadcrumbs = (
    <Breadcrumbs
      items={[
        { label: school.name, href: `/schools/${school.id}` },
        { label: "Studies", href: `/schools/${school.id}/studies` },
        { label: physicalClass.name, href: term ? `${classPath}?term=${encodeURIComponent(term.id)}` : classPath },
        { label: "Marksheet" },
      ]}
    />
  );

  if (!term) {
    return (
      <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {breadcrumbs}
        <PageHeader title={`${physicalClass.name} marksheet`} />
        <EmptyState
          title="No terms in this academic year"
          description={`The marksheet is worked out per term, and this ${w.class}'s academic year has none.`}
          Icon={CalendarRange}
        />
      </main>
    );
  }

  const detailed = searchParams.detail === DETAIL_ON;
  // Downloads are for who manages Studies (2026-12-16); everyone else sees
  // the marksheet on screen. The route decides again.
  const reports = await canManageStudies(access);
  const full = await getMarksheet(
    school.id,
    physicalClass,
    showYear ? { kind: "year", terms } : { kind: "term", term },
  );
  const sheet = detailed ? full : marksOnly(full);
  const note = detailed ? full.notes.detailed : full.notes.marksOnly;

  const period = showYear ? "the year" : term.name;
  const termQuery = `?term=${encodeURIComponent(term.id)}`;
  const periodQuery = showYear ? `?term=${ANNUAL_MARKSHEET}` : termQuery;
  const detailQuery = detailed ? `&detail=${DETAIL_ON}` : "";
  // The switch's words: what the other view adds or leaves out.
  const partsName = showYear ? "each term" : tvet ? "FA, IA and CA" : "CAT and exam";
  // A TVET level's Results has a year view; General Education's shows a term.
  const resultsHref = showYear && tvet ? `${classPath}/results?view=year` : `${classPath}/results${termQuery}`;

  return (
    // Printed landscape: every subject's columns do not fit a portrait A4.
    <main id="main" tabIndex={-1} data-print-page="wide" className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {breadcrumbs}

      <PageHeader
        title={`${physicalClass.name} marksheet`}
        description={`${levelAndTrade} · ${physicalClass.academicYearName} · ${period}. ${note} A student is placed once every ${w.subject} is complete for them.`}
        actions={
          <>
            <Button variant="outline" nativeButton={false} render={<Link href={resultsHref} />}>
              <Trophy /> Results
            </Button>
            {reports && sheet.rows.length > 0 && sheet.groups.length > 0 ? (
              <DownloadMenu
                pdf={`${classPath}/marksheet/export${periodQuery}${detailQuery}&format=pdf`}
                excel={`${classPath}/marksheet/export${periodQuery}${detailQuery}`}
              />
            ) : null}
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <TermLinks
          basePath={`${classPath}/marksheet`}
          terms={terms}
          activeId={showYear ? "year" : term.id}
          yearHref={`${classPath}/marksheet?term=${ANNUAL_MARKSHEET}${detailQuery}`}
          query={detailQuery}
        />
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={
            <Link
              href={`${classPath}/marksheet${periodQuery}${detailed ? "" : `&detail=${DETAIL_ON}`}`}
              aria-pressed={detailed}
            />
          }
        >
          {detailed ? <ListCollapse /> : <ListTree />}
          {detailed ? "Show marks only" : `Show ${partsName}`}
        </Button>
      </div>

      {sheet.students === 0 ? (
        <EmptyState
          title={showYear ? `No students in this ${w.class} this year` : `No students in this ${w.class} this term`}
          description={`Students enrolled in the ${w.class} during the ${showYear ? "year" : "term"} appear here.`}
          Icon={Users}
        />
      ) : sheet.subjects === 0 ? (
        <EmptyState
          title={`No ${w.subjects} in ${levelAndTrade} yet`}
          description={`${w.Subjects} are added on the ${w.level}'s page under Studies.`}
          Icon={Trophy}
        />
      ) : sheet.groups.length === 0 ? (
        <EmptyState
          title={`No ${w.subject} has tests this ${showYear ? "year" : "term"}`}
          description={`A ${w.subject} counts once its sheet has a test; add one from the ${w.subject}'s page.`}
          Icon={Trophy}
        />
      ) : (
        <MarksheetTable
          label={`Marksheet of ${physicalClass.name}, ${period}`}
          groups={sheet.groups}
          totalOutOf={sheet.totalOutOf}
          rows={sheet.rows}
          groupHref={(subjectId) => `${classPath}/subjects/${subjectId}${termQuery}`}
        />
      )}
    </main>
  );
}
