import { useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { fmtNumber } from "../../../../../lib/format";
import { useFrame } from "../../../../../school/frame";
import { TermChoice, type MarksClass, type Term } from "../../../../../school/studies";
import { Notice } from "../../../../../ui/components";
import { confirmAction } from "../../../../../ui/forms";
import { Badge, Body, Downloads, Empty, Row, Section, ViewScreen, type Tone } from "../../../../../ui/kit";

type Subject = {
  id: string;
  name: string;
  code: string | null;
  maxMarks: number;
  isActive: boolean;
  teacher: { name: string } | null;
  progress: { label: string; state: string };
  mayEnter: boolean;
};
type Data = {
  physicalClass: MarksClass;
  terms: Term[];
  term: Term | null;
  rosterSize?: number;
  subjects?: Subject[];
  managesAll?: boolean;
  expelled?: { id: string; name: string; studentNumber: string }[];
  canUndoExpulsion?: boolean;
  canDownloadReportCards?: boolean;
};

const PROGRESS_TONE: Record<string, Tone> = { complete: "success", "in-progress": "info", gap: "warning", "not-started": "neutral" };

/** A class's marks for a term: each subject's progress, and the class's results, remarks and marksheet. */
export default function ClassMarks() {
  const { classId } = useLocalSearchParams<{ classId: string }>();
  const { frame, area } = useFrame();
  const [term, setTerm] = useState<string | undefined>(undefined);
  const w = frame?.wording;

  return (
    <ViewScreen<Data> area={area} view="studies.class" query={{ classId, term }} title={(data) => data.physicalClass.name}>
      {(data, reload) => {
        if (!data.term) {
          return <Empty title="No terms yet">An administrator adds the year's terms in Settings.</Empty>;
        }

        const termId = data.term.id;
        const subjects = data.subjects ?? [];

        return (
          <>
            <TermChoice terms={data.terms} value={termId} onChange={setTerm} />
            <Body muted>
              {data.physicalClass.level}
              {data.physicalClass.tradeName ? ` · ${data.physicalClass.tradeName}` : ""} · {data.physicalClass.academicYearName} · {fmtNumber(data.rosterSize ?? 0)} students
            </Body>

            <Section title={w?.Subjects ?? "Subjects"} sub="Open one to enter its marks.">
              {subjects.length === 0 ? <Empty title={`No ${w?.subjects ?? "subjects"} for this level`}>They are added in Studies, under the level.</Empty> : null}
              {subjects.map((subject) => (
                <Row
                  key={subject.id}
                  muted={!subject.isActive}
                  title={`${subject.name}${subject.code ? ` (${subject.code})` : ""}`}
                  lines={[subject.teacher ? subject.teacher.name : "No teacher yet", subject.mayEnter ? null : "You can look; only its teachers enter marks."]}
                  right={<Badge tone={PROGRESS_TONE[subject.progress.state] ?? "neutral"}>{subject.progress.label}</Badge>}
                  href={`/studies/class/${classId}/sheet?subjectId=${subject.id}&term=${termId}`}
                />
              ))}
            </Section>

            <Section title="For the whole class">
              <Row title="Results" lines={["Totals, positions and analysis"]} href={`/studies/class/${classId}/results?term=${termId}`} />
              <Row title="Report-card remarks" lines={["Remarks, comments and decisions"]} href={`/studies/class/${classId}/remarks?term=${termId}`} />
              <Row title="Marksheet" lines={["Every subject's marks on one sheet"]} href={`/studies/class/${classId}/marksheet?term=${termId}`} />
            </Section>

            {data.canDownloadReportCards ? (
              <Downloads area={area} pdf={`studies/classes/${classId}/report-cards?period=${termId}`} label="Report cards" />
            ) : null}
            <Downloads area={area} pdf={`studies/classes/${classId}/export?term=${termId}&format=pdf`} excel={`studies/classes/${classId}/export?term=${termId}`} label="Marks progress" />

            {(data.expelled ?? []).length > 0 ? (
              <Section title="Expelled from this class" sub="They stay on the records but leave its marks and results.">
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
                              message: "They come back to the class list, its marks and results.",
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
            {!data.managesAll && subjects.some((s) => !s.mayEnter) ? <Notice tone="info">You enter marks only for the {w?.subjects ?? "subjects"} you teach here.</Notice> : null}
          </>
        );
      }}
    </ViewScreen>
  );
}
