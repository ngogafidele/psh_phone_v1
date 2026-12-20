import { useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { fmtNumber } from "../../../../../lib/format";
import { useFrame } from "../../../../../school/frame";
import { Analysis, mark, TermChoice, type MarksAnalysis, type MarksClass, type Term } from "../../../../../school/studies";
import { Notice } from "../../../../../ui/components";
import { confirmAction } from "../../../../../ui/forms";
import { Badge, Body, Downloads, Empty, Row, Section, Stat, StatGrid, ViewScreen } from "../../../../../ui/kit";

type Subject = { id: string; name: string; code: string | null; maxMarks: number; gap: string | null; assessed: boolean };
type Cell = { total: number | null; missing: number } | null;
type TermRow = {
  student: { id: string; name: string; studentNumber: string };
  results: Record<string, Cell>;
  term: { total: number | null; possible: number; percentage: number | null; incomplete: number };
  position: number | null;
};
type YearRow = {
  student: { id: string; name: string; studentNumber: string };
  year: { percentage: number | null };
  position: number | null;
  notYetCompetent: number;
};
type Data = {
  view?: "term" | "year";
  physicalClass: MarksClass;
  terms: Term[];
  term: Term | null;
  tvet: boolean;
  reports?: boolean;
  subjects?: Subject[];
  notAssessed?: Subject[];
  possible?: number;
  rows?: TermRow[];
  average?: number | null;
  analysis?: MarksAnalysis | null;
  expelled?: { id: string; name: string; studentNumber: string }[];
  canUndoExpulsion?: boolean;
  classYear?: { rows: YearRow[] };
  assessed?: { id: string; name: string }[];
  yearAverage?: number | null;
  withNyc?: number;
};

const YEAR = "year";

/** A class's results: positions, totals and analysis for a term, or at TVET for the year. */
export default function ClassResults() {
  const params = useLocalSearchParams<{ classId: string; term?: string }>();
  const { frame, area } = useFrame();
  const [choice, setChoice] = useState<string | undefined>(params.term);
  const yearView = choice === YEAR;
  const w = frame?.wording;

  return (
    <ViewScreen<Data>
      area={area}
      view="studies.results"
      query={{ classId: params.classId, term: yearView ? undefined : choice, view: yearView ? "year" : undefined }}
      title={(data) => `${data.physicalClass.name} results`}
    >
      {(data, reload) => {
        if (!data.term) return <Empty title="No terms yet" />;

        const termId = data.term.id;
        const exportPath = `studies/classes/${params.classId}/results/export?term=${termId}${yearView ? "&view=year" : ""}`;

        return (
          <>
            <TermChoice terms={data.terms} value={yearView ? YEAR : termId} onChange={setChoice} extra={data.tvet ? [{ value: YEAR, label: "Year" }] : []} />

            {data.view === "year" && data.classYear ? (
              <>
                <StatGrid>
                  <Stat label="Class average" value={data.yearAverage === null || data.yearAverage === undefined ? "–" : `${mark(data.yearAverage)}%`} />
                  <Stat label="Modules assessed" value={fmtNumber(data.assessed?.length ?? 0)} />
                  <Stat label="With a module not yet competent" value={fmtNumber(data.withNyc ?? 0)} tone={data.withNyc ? "warning" : undefined} />
                </StatGrid>
                <Section title="Students">
                  {data.classYear.rows.map((row) => (
                    <Row
                      key={row.student.id}
                      title={`${row.position ?? "–"}. ${row.student.name}`}
                      lines={[row.student.studentNumber, row.notYetCompetent > 0 ? `${row.notYetCompetent} modules not yet competent` : null]}
                      right={<Badge tone="info">{row.year.percentage === null ? "–" : `${mark(row.year.percentage)}%`}</Badge>}
                    />
                  ))}
                </Section>
              </>
            ) : (
              <>
                <StatGrid>
                  <Stat label="Class average" value={data.average === null || data.average === undefined ? "–" : `${mark(data.average)}%`} />
                  <Stat label={`${w?.Subjects ?? "Subjects"}`} value={fmtNumber(data.subjects?.length ?? 0)} hint={`Out of ${fmtNumber(data.possible ?? 0)} in all`} />
                </StatGrid>
                {(data.subjects ?? []).some((subject) => subject.gap) ? (
                  <Notice tone="warning">
                    Still being marked: {(data.subjects ?? []).filter((subject) => subject.gap).map((subject) => `${subject.code ?? subject.name} (${subject.gap})`).join(", ")}
                  </Notice>
                ) : null}
                {(data.notAssessed ?? []).length > 0 ? <Body muted>Not assessed this term: {data.notAssessed!.map((subject) => subject.name).join(", ")}</Body> : null}
                <Section title="Students" sub="Position, then each subject's total.">
                  {(data.rows ?? []).length === 0 ? <Empty title="No students this term" /> : null}
                  {(data.rows ?? []).map((row) => (
                    <Row
                      key={row.student.id}
                      title={`${row.position ?? "–"}. ${row.student.name}`}
                      lines={[
                        (data.subjects ?? []).map((subject) => `${subject.code ?? subject.name} ${mark(row.results[subject.id]?.total ?? null) || "–"}`).join(" · "),
                        row.term.incomplete > 0 ? `${row.term.incomplete} not complete yet` : null,
                      ]}
                      right={<Badge tone="info">{row.term.percentage === null ? "–" : `${mark(row.term.percentage)}%`}</Badge>}
                    />
                  ))}
                </Section>
              </>
            )}

            {data.analysis ? <Analysis analysis={data.analysis} /> : null}
            {data.reports ? <Downloads area={area} pdf={`${exportPath}&format=pdf`} excel={exportPath} label="Results" /> : null}
            {data.reports ? <Downloads area={area} pdf={`studies/classes/${params.classId}/report-cards?period=${yearView ? "annual" : termId}`} label="Report cards" /> : null}

            {(data.expelled ?? []).length > 0 ? (
              <Section title="Expelled from this class">
                {data.expelled!.map((student) => (
                  <Row
                    key={student.id}
                    title={student.name}
                    lines={[student.studentNumber]}
                    onPress={
                      data.canUndoExpulsion
                        ? () =>
                            confirmAction(area, {
                              title: `Undo ${student.name}'s expulsion?`,
                              message: "They come back to the class list and its results.",
                              confirm: "Undo expulsion",
                              action: "discipline.undoExpulsion",
                              args: { studentId: student.id },
                              onDone: reload,
                            })
                        : undefined
                    }
                  />
                ))}
              </Section>
            ) : null}
          </>
        );
      }}
    </ViewScreen>
  );
}
