import { CalendarRange, Trophy, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { ReportCardsMenu } from "@/components/studies/marks/report-cards-menu";
import { ReportNotesGrid, type DecisionOption, type NotesRow } from "@/components/studies/marks/report-notes-grid";
import { TermLinks } from "@/components/studies/marks/term-links";
import { buttonVariants } from "@/components/ui/button";
import { requireSchoolAccess } from "@/lib/authz";
import { getFeature } from "@/lib/features";
import { chooseTerm, findMarksClass, isTvetClass, listClassTerms } from "@/lib/queries/marks";
import { getClassReportCards } from "@/lib/queries/report-cards";
import { reportNotesAccess } from "@/lib/queries/report-notes";
import { canManageStudies } from "@/lib/queries/staff";
import { getClassYear, getTvetReports } from "@/lib/queries/tvet";
import { DECISION_LABELS, DELIBERATION_LABELS, DELIBERATIONS } from "@/lib/report-cards";
import { suggestedManagerComment } from "@/lib/tvet-report";
import { wordingFor } from "@/lib/wording";

export const metadata: Metadata = {
  title: getFeature("studies").name,
};

/**
 * What a class's report cards say in words (report cards stage 2,
 * 2026-11-04): for each term, every student's class teacher's remark and head
 * teacher's comment; for the year (`?term=annual`), the decision and the head
 * teacher's comment. Whatever is left blank is printed as a ruled line to
 * write by hand.
 *
 * Every member who can use Studies sees it; who may type which is
 * `reportNotesAccess`, checked again by the action.
 */
export default async function ClassRemarksPage(
  props: PageProps<"/schools/[schoolId]/studies/classes/[classId]/remarks">,
) {
  const { schoolId, classId } = await props.params;
  const searchParams = await props.searchParams;
  const access = await requireSchoolAccess(schoolId);
  // Report cards are for who manages Studies (2026-12-16); the route decides again.
  const reports = await canManageStudies(access);
  const { school } = access;
  const w = wordingFor(school);

  const physicalClass = await findMarksClass(school.id, classId);
  if (!physicalClass) notFound();

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const requested = typeof searchParams.term === "string" ? searchParams.term : undefined;
  const annual = requested === "annual";
  const term = annual ? null : chooseTerm(terms, requested);
  const period = annual ? "annual" : (term?.id ?? null);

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
        { label: "Remarks" },
      ]}
    />
  );

  if (terms.length === 0 || !period) {
    return (
      <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {breadcrumbs}
        <PageHeader title={`${physicalClass.name} remarks`} />
        <EmptyState
          title="No terms in this academic year"
          description={`Report cards are made per term and for the year, and this ${w.class}'s academic year has no terms.`}
          Icon={CalendarRange}
        />
      </main>
    );
  }

  const tvet = isTvetClass(physicalClass);
  // The year's last term: its report is the annual one (see the note on the page).
  const lastTerm = !annual && term !== null && term.id === terms.at(-1)?.id;
  const [permission, { cards }, classYear, tvetReports] = await Promise.all([
    reportNotesAccess(access, physicalClass),
    getClassReportCards({
      schoolId: school.id,
      physicalClass,
      kind: annual ? "annual" : "term",
      terms: annual ? terms : [term!],
      // Conduct is not shown here; the cards still print it.
      withConduct: false,
    }),
    // A TVET level's year is its own reckoning: annual averages over the
    // terms each module was assessed in (TVET Studies stage 2).
    tvet && annual ? getClassYear(school.id, physicalClass, terms) : Promise.resolve(null),
    // The reports as printed, for the School Manager's comment from the
    // results (2026-12-16). Not on the last term's tab: its report is the
    // annual one, which prints the comment under Annual.
    tvet && !lastTerm
      ? getTvetReports({
          schoolId: school.id,
          physicalClass,
          kind: annual ? "annual" : "term",
          terms: annual ? terms : terms.slice(0, terms.findIndex((each) => each.id === term!.id) + 1),
          withConduct: false,
        })
      : Promise.resolve(null),
  ]);
  const suggestions = new Map(
    tvetReports?.reports.map(({ student, report }) => [student.id, suggestedManagerComment(report)]) ?? [],
  );
  const yearRows = new Map(classYear?.rows.map((row) => [row.student.id, row]) ?? []);
  const decisionOptions: DecisionOption[] = tvet
    ? DELIBERATIONS.map((value) => ({ value, label: DELIBERATION_LABELS[value] }))
    : [
        { value: "PROMOTED", label: DECISION_LABELS.PROMOTED },
        { value: "NOT_PROMOTED", label: DECISION_LABELS.NOT_PROMOTED },
      ];

  const rows: NotesRow[] = cards.map(({ student, card, notes }) => ({
    student: { id: student.id, name: student.name, studentNumber: student.studentNumber },
    percentage: classYear
      ? (yearRows.get(student.id)?.year.percentage ?? null)
      : annual
        ? (card.annual?.percentage ?? null)
        : (card.termSummaries[0]?.percentage ?? null),
    position: classYear
      ? (yearRows.get(student.id)?.position ?? null)
      : annual
        ? (card.annual?.position ?? null)
        : (card.termSummaries[0]?.position ?? null),
    classTeacherRemark: annual ? null : (notes.terms[0]?.classTeacherRemark ?? null),
    headTeacherComment: annual ? (notes.year?.headTeacherComment ?? null) : (notes.terms[0]?.headTeacherComment ?? null),
    decision: annual ? ((tvet ? notes.year?.deliberation : notes.year?.decision) ?? null) : null,
    // The year's Not Yet Competent modules, for the deliberation's warning.
    notYetCompetent: classYear ? (yearRows.get(student.id)?.notYetCompetent ?? 0) : null,
    suggestedComment: suggestions.get(student.id) ?? null,
  }));
  const classSize = classYear
    ? classYear.rows.length
    : annual
    ? (cards[0]?.card.annual?.classSize ?? rows.length)
    : (cards[0]?.card.termSummaries[0]?.classSize ?? rows.length);

  const periodName = annual ? "the year" : term!.name;
  const who =
    permission.headTeacher
      ? null
      : permission.classTeacher
        ? annual
          ? `The decision and the ${w.headTeacher}'s comment are written by the ${w.headTeacher}, the Director of Studies or an administrator.`
          : `As the ${w.classTeacher} you write the remarks; the ${w.headTeacher}'s comments are theirs.`
        : `Only the ${w.classTeacher}, the ${w.headTeacher}, the Director of Studies and administrators write these.`;

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {breadcrumbs}

      <PageHeader
        title={`${physicalClass.name} remarks`}
        description={`${levelAndTrade} · ${physicalClass.academicYearName} · ${annual ? "Annual report" : term!.name}. What the report cards say for ${periodName}; anything left blank is printed as a line to write by hand.`}
        actions={
          <>
            <Link
              href={`${classPath}/results${term ? `?term=${encodeURIComponent(term.id)}` : tvet ? "?view=year" : ""}`}
              className={buttonVariants({ variant: "outline" })}
            >
              <Trophy /> Results
            </Link>
            {rows.length > 0 && reports ? (
              <ReportCardsMenu
                schoolId={school.id}
                classId={physicalClass.id}
                className={physicalClass.name}
                terms={terms.map(({ id, name, isCurrent }) => ({ id, name, isCurrent }))}
              />
            ) : null}
          </>
        }
      />

      <TermLinks
        basePath={`${classPath}/remarks`}
        terms={[
          ...terms.map(({ id, name, isCurrent }) => ({ id, name, isCurrent })),
          { id: "annual", name: "Annual", isCurrent: false },
        ]}
        activeId={period}
      />

      {who ? <p className="text-sm text-muted-foreground">{who}</p> : null}
      {tvetReports ? (
        <p className="text-sm text-muted-foreground">
          A {w.headTeacher}&apos;s comment left blank is printed from the results, as shown in grey: Not Yet Competent{" "}
          {w.subjects} first, else the % (80 and above, 70 and above, below 70). Anything typed replaces it.
        </p>
      ) : null}
      {lastTerm ? (
        // The year's last term is printed as the annual report, which carries
        // the year's head teacher's comment, not this term's (2026-12-16).
        <Callout tone="info" title={`The report for ${term!.name} is the annual report`}>
          It prints the {w.headTeacher}&apos;s comment written under{" "}
          <Link href={`${classPath}/remarks?term=annual`} className="font-medium underline underline-offset-2">
            Annual
          </Link>
          . {w.HeadTeacher}&apos;s comments written here for {term!.name} are kept but not printed. The{" "}
          {w.classTeacher}&apos;s remarks here are printed as usual.
        </Callout>
      ) : null}
      {classYear ? (
        <p className="text-sm text-muted-foreground">
          The deliberation is the {w.headTeacher}&apos;s; each {w.subject}&apos;s Competent / Not Yet Competent, and the
          re-assessments, are on the results for the year.
        </p>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          title={annual ? `No students in this ${w.class} this year` : `No students in this ${w.class} this term`}
          description={`Students enrolled in the ${w.class} appear here.`}
          Icon={Users}
        />
      ) : (
        <ReportNotesGrid
          // A new period starts with nothing edited.
          key={period}
          schoolId={school.id}
          classId={physicalClass.id}
          period={period}
          rows={rows}
          canClassTeacher={permission.classTeacher}
          canHeadTeacher={permission.headTeacher}
          classSize={classSize}
          wording={w}
          decisionOptions={decisionOptions}
        />
      )}
    </main>
  );
}
