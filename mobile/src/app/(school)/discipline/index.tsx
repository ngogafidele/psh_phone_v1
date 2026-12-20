import { router } from "expo-router";

import { fmtNumber } from "../../../lib/format";
import { PointsBadge, StandingBadge } from "../../../school/discipline";
import { useFrame } from "../../../school/frame";
import { Button, Notice } from "../../../ui/components";
import { FormModal, useForms } from "../../../ui/forms";
import { Badge, Downloads, Empty, Inline, Row, Section, Stat, StatGrid, ViewScreen } from "../../../ui/kit";

type Data = {
  termId: string | null;
  termName: string | null;
  totalStudents: number;
  averagePoints: number | null;
  totalViolations: number;
  studentsWithDeductions: number;
  classes: { id: string; name: string; level: string; studentCount: number; averagePoints: number | null; studentsWithDeductions: number; belowRedLine: number; needsDecision: number }[];
  redLine: number | null;
  belowRedLine: { id: string; name: string; studentNumber: string; className: string; current: number; standing: string; reasons: string[] }[];
  startingPoints: number;
  terms: { id: string; name: string; isCurrent: boolean; academicYear?: { name: string } }[];
  canChangeTerm: boolean;
};

/** Discipline: the term's points, who needs a decision, and every class. */
export default function DisciplineHome() {
  const { frame, area } = useFrame();
  const forms = useForms();
  const w = frame?.wording;

  return (
    <ViewScreen<Data> area={area} view="discipline.overview" title="Discipline">
      {(data, reload) => (
        <>
          <Notice tone="info">
            {data.termName
              ? `Every student starts ${data.termName} on ${data.startingPoints} points. Scores are derived from recorded violations.${data.redLine !== null ? ` Red line: ${data.redLine}.` : ""}`
              : "No current term, so no points are being kept. Set the current term to start."}
          </Notice>
          <Inline>
            {data.canChangeTerm ? (
              <Button
                label="Change the current term"
                variant="secondary"
                onPress={() =>
                  forms.open({
                    title: "Change the current term",
                    action: "discipline.setCurrentTerm",
                    intro: <Notice tone="warning">Every student starts the new term on {data.startingPoints} points. Earlier terms are kept.</Notice>,
                    fields: [
                      {
                        name: "termId",
                        label: "Term",
                        kind: "select",
                        options: data.terms.map((term) => ({ value: term.id, label: `${term.name}${term.academicYear ? ` · ${term.academicYear.name}` : ""}${term.isCurrent ? " (current)" : ""}` })),
                      },
                    ],
                    initial: { termId: data.termId ?? "" },
                    success: "Current term changed.",
                    onDone: reload,
                  })
                }
              />
            ) : null}
            <Button label="Manage violations" variant="secondary" onPress={() => router.push("/discipline/violations")} />
          </Inline>
          <StatGrid>
            <Stat label="Students" value={fmtNumber(data.totalStudents)} />
            <Stat label="Average points" value={data.averagePoints === null ? "—" : `${data.averagePoints} / ${data.startingPoints}`} hint={data.termName ?? undefined} />
            <Stat label="Violations recorded" value={fmtNumber(data.totalViolations)} />
            <Stat label="Students with deductions" value={fmtNumber(data.studentsWithDeductions)} tone={data.studentsWithDeductions > 0 ? "warning" : "success"} />
          </StatGrid>

          {(data.redLine !== null || data.belowRedLine.length > 0) && data.termName ? (
            <Section
              title="Needing a decision"
              sub={
                data.redLine !== null
                  ? `Under ${data.redLine} points in ${data.termName}, or with a violation that came with a decision.`
                  : `Students with a violation in ${data.termName} that came with a decision.`
              }
            >
              {data.belowRedLine.length === 0 ? (
                <Empty title={`No student needs a decision in ${data.termName}`} />
              ) : (
                data.belowRedLine.map((student) => (
                  <Row
                    key={student.id}
                    title={student.name}
                    lines={[`${student.studentNumber} · ${student.className}`, student.reasons.join(" · ")]}
                    right={<PointsBadge current={student.current} startingPoints={data.startingPoints} redLine={data.redLine} />}
                    href={`/discipline/student/${student.id}`}
                  />
                ))
              )}
            </Section>
          ) : null}

          <Section title={w?.Classes ?? "Classes"}>
            {data.classes.length === 0 ? (
              <Empty title={`No ${w?.classes ?? "classes"} this year`}>Create {w?.classes ?? "classes"} in Students first.</Empty>
            ) : (
              data.classes.map((entry) => (
                <Row
                  key={entry.id}
                  title={entry.name}
                  lines={[
                    `${entry.level} · ${fmtNumber(entry.studentCount)} students${data.termName ? ` · ${data.termName}` : ""}`,
                    `Average ${entry.averagePoints ?? "—"} · ${fmtNumber(entry.studentsWithDeductions)} with deductions`,
                  ]}
                  right={entry.needsDecision > 0 ? <Badge tone="danger">{`${entry.needsDecision} need a decision`}</Badge> : entry.belowRedLine > 0 ? <StandingBadge standing="decided" /> : undefined}
                  href={`/discipline/class/${entry.id}`}
                />
              ))
            )}
          </Section>

          <Downloads area={area} pdf="discipline/export?format=pdf" excel="discipline/export" />
          <FormModal area={area} config={forms.config} onClose={forms.close} />
        </>
      )}
    </ViewScreen>
  );
}
