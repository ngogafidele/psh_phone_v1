import { CalendarRange, ClipboardList, Plus, Users } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { ContextChip, PageHeader } from "@/components/layout/page-header";
import { Callout } from "@/components/shared/callout";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { AssessmentDialog } from "@/components/studies/marks/assessment-dialog";
import { MarkGrid } from "@/components/studies/marks/mark-grid";
import { MarksAnalysisPanel } from "@/components/studies/marks/marks-analysis-panel";
import { ReassessmentGrid } from "@/components/studies/marks/reassessment-grid";
import { TermLinks } from "@/components/studies/marks/term-links";
import { UploadMarksDialog } from "@/components/studies/marks/upload-marks-dialog";
import { Button } from "@/components/ui/button";
import { requireSchoolAccess } from "@/lib/authz";
import { getFeature } from "@/lib/features";
import { formatNumber } from "@/lib/format";
import {
  DEFAULT_CAT_PERCENT,
  TVET_KIND_LABEL,
  tvetKindsFor,
  nextTestTitle,
  sheetGap,
  sheetShares,
  type SheetWeights,
} from "@/lib/marks";
import { sheetAnalysis, sheetPassLine } from "@/lib/marks-analysis";
import { wordingFor } from "@/lib/wording";
import {
  chooseTerm,
  findMarksClass,
  getMarkSheet,
  listClassTerms,
  marksAccess,
  mayEnter,
  isTvetClass,
  newSheetScheme,
  termRoster,
} from "@/lib/queries/marks";
import { getClassYear } from "@/lib/queries/tvet";

export const metadata: Metadata = {
  title: getFeature("studies").name,
};

/**
 * One subject's mark sheet for a class and term: its tests (any number of
 * CATs, one exam; or at TVET, Formative, Integrated and Comprehensive
 * assessments, 2026-12-09) and every student's marks on them. Those who may mark the
 * subject add tests and enter marks; everyone else sees the same grid, read
 * only. A subject of another school, or not at the class's level, is a 404.
 */
export default async function MarkSheetPage(
  props: PageProps<"/schools/[schoolId]/studies/classes/[classId]/subjects/[subjectId]">,
) {
  const { schoolId, classId, subjectId } = await props.params;
  const searchParams = await props.searchParams;
  const access = await requireSchoolAccess(schoolId);
  const { school } = access;
  const w = wordingFor(school);

  const physicalClass = await findMarksClass(school.id, classId);
  if (!physicalClass) notFound();

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const requested = typeof searchParams.term === "string" ? searchParams.term : undefined;
  const term = chooseTerm(terms, requested);
  if (!term) notFound();

  const [view, roster, permission] = await Promise.all([
    getMarkSheet(school.id, physicalClass, subjectId, term.id),
    termRoster(school.id, physicalClass.id, term),
    marksAccess(access, physicalClass),
  ]);
  if (!view) notFound();

  // A TVET level's year in this module: annual marks, re-assessments, C/NYC.
  const classYear = isTvetClass(physicalClass) ? await getClassYear(school.id, physicalClass, terms) : null;
  const yearModule = classYear?.modules.find((module) => module.id === subjectId) ?? null;

  const { subject, sheet } = view;
  const canEdit = mayEnter(permission, subject.id);
  const canAddTests = canEdit && subject.isActive;

  // A sheet keeps the scheme it was opened with; a new one takes the class's.
  const weights: SheetWeights = sheet ?? {
    maxMarks: subject.maxMarks,
    catPercent: DEFAULT_CAT_PERCENT,
    scheme: newSheetScheme(physicalClass),
  };
  const tvet = weights.scheme === "TVET";
  const shares = sheetShares(weights);
  const tests = sheet?.tests ?? [];
  const hasExam = tests.some((test) => test.kind === "EXAM");
  const gap = sheet ? sheetGap(weights, tests) : null;

  // The analysis, for who may mark the subject only (2026-12-16), as the
  // download: who manages Studies and the subject's own teachers.
  const analysis =
    canEdit && sheet && tests.length > 0 && roster.length > 0
      ? sheetAnalysis({
          weights,
          tests,
          studentIds: roster.map((student) => student.id),
          scores: sheet.scores,
          passLine: sheetPassLine(weights.scheme, subject.kind, classYear?.passLines.lines ?? null),
        })
      : null;

  const classPath = `/schools/${school.id}/studies/classes/${physicalClass.id}`;
  const exportPath = `${classPath}/subjects/${subject.id}/export?term=${encodeURIComponent(term.id)}`;
  const target = { classId: physicalClass.id, subjectId: subject.id, termId: term.id };

  const addCat = (
    <AssessmentDialog
      schoolId={school.id}
      kind="CAT"
      target={target}
      defaultTitle={nextTestTitle("CAT", tests.map((test) => test.title))}
      wording={w}
      trigger={
        <Button variant={tests.length === 0 ? "default" : "outline"}>
          <Plus /> Add CAT
        </Button>
      }
    />
  );
  // TVET: one button per kind the module takes (integrated for specific
  // modules only); several of each kind may be added.
  const tvetKinds = tvetKindsFor(subject.kind);
  const addTvet = tvetKinds.map((kind, index) => (
    <AssessmentDialog
      key={kind}
      schoolId={school.id}
      kind={kind}
      target={target}
      defaultTitle={nextTestTitle(kind, tests.map((test) => test.title))}
      wording={w}
      trigger={
        <Button variant={tests.length === 0 && index === 0 ? "default" : "outline"}>
          <Plus /> Add {TVET_KIND_LABEL[kind].toLowerCase()}
        </Button>
      }
    />
  ));
  // The assessments an upload's template may be for that are not on the sheet
  // yet, named as the Add buttons would name them (2026-12-10).
  const existingTitles = tests.map((test) => test.title);
  const uploadChoices = !canAddTests
    ? []
    : tvet
      ? tvetKinds.map((kind) => ({
          kind,
          label: `New ${TVET_KIND_LABEL[kind].toLowerCase()}`,
          title: nextTestTitle(kind, existingTitles),
        }))
      : [
          { kind: "CAT", label: "New CAT", title: nextTestTitle("CAT", existingTitles) },
          ...(hasExam ? [] : [{ kind: "EXAM", label: "New exam", title: "Exam" }]),
        ];
  const addExam = hasExam ? null : (
    <AssessmentDialog
      schoolId={school.id}
      kind="EXAM"
      target={target}
      defaultTitle="Exam"
      wording={w}
      trigger={
        <Button variant="outline">
          <Plus /> Add exam
        </Button>
      }
    />
  );

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Studies", href: `/schools/${school.id}/studies` },
          { label: physicalClass.name, href: `${classPath}?term=${encodeURIComponent(term.id)}` },
          { label: subject.name },
        ]}
      />

      {/* Compact, so the first mark is near the top of a phone's screen
          (audit SD-31): the class, term and scale as chips, not a paragraph. */}
      <PageHeader
        title={subject.name}
        context={
          <>
            <ContextChip>{physicalClass.name}</ContextChip>
            <ContextChip>
              {term.name} · {physicalClass.academicYearName}
            </ContextChip>
            {tvet ? (
              <ContextChip>Weight {formatNumber(weights.maxMarks)}: the average of its kinds</ContextChip>
            ) : (
              <ContextChip>
                Out of {formatNumber(weights.maxMarks)}: CATs {formatNumber(shares.cat)} · Exam{" "}
                {formatNumber(shares.exam)}
              </ContextChip>
            )}
          </>
        }
        actions={
          <>
            {canAddTests && tvet ? addTvet : null}
            {canAddTests && !tvet ? addCat : null}
            {canAddTests && !tvet ? addExam : null}
            {/* Who may mark the subject (2026-12-10); a switched-off subject
                with no tests has nothing a file could fill. */}
            {canEdit && roster.length > 0 && (tests.length > 0 || subject.isActive) ? (
              <UploadMarksDialog
                schoolId={school.id}
                target={target}
                subjectName={subject.name}
                templatePath={`${classPath}/subjects/${subject.id}/marks-template`}
                assessments={tests.map((test) => ({ id: test.id, title: test.title, maxScore: test.maxScore }))}
                newChoices={uploadChoices}
              />
            ) : null}
            {/* Who may mark it only (2026-12-16): who manages Studies and the
                subject's own teacher. Everyone else views the sheet. */}
            {canEdit && roster.length > 0 && tests.length > 0 ? (
              <DownloadMenu pdf={`${exportPath}&format=pdf`} excel={exportPath} />
            ) : null}
          </>
        }
      />

      <TermLinks basePath={`${classPath}/subjects/${subject.id}`} terms={terms} activeId={term.id} />

      {!canEdit && tests.length > 0 ? (
        <Callout tone="info">
          You can view these marks. Only the {w.subject}&apos;s teachers, the DOS and administrators can change them.
        </Callout>
      ) : null}

      {!subject.isActive ? (
        <Callout tone="warning">
          {subject.name} is switched off, so no tests can be added. Marks on its existing tests can still be changed.
        </Callout>
      ) : null}

      {/* A TVET sheet with any assessment has no gap: its mark averages the kinds it has. */}
      {gap && tests.length > 0 && !tvet ? (
        <Callout tone="info">
          {`${gap}: totals show once ${shares.cat > 0 && !tests.some((test) => test.kind === "CAT") ? "a CAT" : "the exam"} is added and marked.`}
        </Callout>
      ) : null}

      {roster.length === 0 ? (
        <EmptyState
          title={`No students in this ${w.class} this term`}
          description={`Students enrolled in the ${w.class} during the term appear here. Enrolment is done under Students.`}
          Icon={Users}
        />
      ) : tests.length === 0 ? (
        <EmptyState
          title="No tests yet"
          description={
            canAddTests
              ? tvet
                ? tvetKinds.includes("INTEGRATED")
                  ? `Add the formative, integrated and comprehensive assessments you give (as many of each as you like, each out of any number). Each kind is scaled to the weight, ${formatNumber(weights.maxMarks)}, and the term's mark is their average. Integrated assessment is optional.`
                  : `Add the formative and comprehensive assessments you give (as many of each as you like, each out of any number). Each kind is scaled to the weight, ${formatNumber(weights.maxMarks)}, and the term's mark is their average. Integrated assessment is for specific modules only.`
                : `Add the CATs you give (as many as you like, each out of any number) and the exam. They are scaled to ${formatNumber(shares.cat)} and ${formatNumber(shares.exam)}.`
              : `Whoever teaches ${subject.name} adds its tests and marks here.`
          }
          Icon={term.startDate > new Date() ? CalendarRange : ClipboardList}
          action={
            canAddTests ? (
              <div className="flex flex-wrap justify-center gap-2">
                {tvet ? addTvet : (
                  <>
                    {addCat}
                    {addExam}
                  </>
                )}
              </div>
            ) : undefined
          }
        />
      ) : (
        <MarkGrid
          schoolId={school.id}
          sheetId={sheet!.id}
          weights={weights}
          tests={tests}
          students={roster}
          scores={sheet!.scores}
          canEdit={canEdit}
        />
      )}

      {analysis ? (
        <MarksAnalysisPanel
          analysis={analysis}
          description={`${subject.name} in ${physicalClass.name}, ${term.name}: worked out from the marks above each time the page opens.`}
        />
      ) : null}

      {classYear && yearModule?.assessed ? (
        <section aria-labelledby="module-year" className="space-y-3">
          <div>
            <h2 id="module-year" className="text-base font-semibold tracking-tight md:text-lg">
              The year · {physicalClass.academicYearName}
            </h2>
            <p className="text-sm text-muted-foreground">
              Each kind&apos;s average over the terms it was given, averaged. Pass line {yearModule.passLine}%: below it, a
              re-assessment decides Competent (C) or Not Yet Competent (NYC).
            </p>
          </div>
          <ReassessmentGrid
            schoolId={school.id}
            classId={physicalClass.id}
            subjectId={subjectId}
            weight={yearModule.weight}
            passLine={yearModule.passLine}
            canEdit={canEdit}
            rows={classYear.rows
              .filter((row) => row.cells[subjectId])
              .map((row) => {
                const cell = row.cells[subjectId];
                return {
                  student: row.student,
                  average: cell.year.average,
                  percent: cell.year.percent,
                  provisional: cell.year.provisional,
                  mayReassess: cell.mayReassess,
                  reassessment: cell.reassessment,
                };
              })}
          />
        </section>
      ) : null}
    </main>
  );
}
