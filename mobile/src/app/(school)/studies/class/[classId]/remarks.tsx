import { useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { useFrame } from "../../../../../school/frame";
import { mark, TermChoice, type MarksClass, type Term } from "../../../../../school/studies";
import { Notice } from "../../../../../ui/components";
import { FormModal, useForms, type FieldSpec } from "../../../../../ui/forms";
import { Badge, Body, Downloads, Empty, Row, Section, ViewScreen } from "../../../../../ui/kit";

type NoteRow = {
  student: { id: string; name: string; studentNumber: string };
  percentage: number | null;
  position: number | null;
  classTeacherRemark: string | null;
  headTeacherComment: string | null;
  decision: string | null;
  notYetCompetent: number | null;
  suggestedComment: string | null;
};
type Data = {
  physicalClass: MarksClass;
  terms: Term[];
  term: Term | null;
  annual: boolean;
  period: string | null;
  tvet?: boolean;
  reports: boolean;
  permission?: { classTeacher: boolean; headTeacher: boolean };
  decisionOptions?: { value: string; label: string }[];
  rows?: NoteRow[];
};

const ANNUAL = "annual";

/** What goes on the report cards: the class teacher's remark, the head teacher's comment and the year's decision. */
export default function ReportRemarks() {
  const params = useLocalSearchParams<{ classId: string; term?: string }>();
  const { frame, area } = useFrame();
  const forms = useForms();
  const [choice, setChoice] = useState<string | undefined>(params.term);
  const w = frame?.wording;

  return (
    <ViewScreen<Data> area={area} view="studies.remarks" query={{ classId: params.classId, term: choice }} title={(data) => `${data.physicalClass.name} remarks`}>
      {(data, reload) => {
        if (!data.period) return <Empty title="No terms yet" />;

        const permission = data.permission ?? { classTeacher: false, headTeacher: false };
        const period = data.period;
        const decisions = data.decisionOptions ?? [];
        const writes = {
          classTeacherRemark: !data.annual && permission.classTeacher,
          headTeacherComment: permission.headTeacher,
          decision: data.annual && permission.headTeacher,
        };
        const any = writes.classTeacherRemark || writes.headTeacherComment || writes.decision;

        function edit(row: NoteRow) {
          const fields: FieldSpec[] = [];

          if (writes.classTeacherRemark) fields.push({ name: "classTeacherRemark", label: `${w?.ClassTeacher ?? "Class teacher"}'s remark`, kind: "multiline" });
          if (writes.headTeacherComment)
            fields.push({ name: "headTeacherComment", label: `${w?.HeadTeacher ?? "Head teacher"}'s comment`, kind: "multiline", hint: row.suggestedComment ? `Suggested: ${row.suggestedComment}` : undefined });
          if (writes.decision) fields.push({ name: "decision", label: "Decision", kind: "select", options: [{ value: "", label: "Not decided" }, ...decisions] });

          forms.open({
            title: row.student.name,
            action: "studies.saveReportNotes",
            fields,
            initial: {
              classTeacherRemark: row.classTeacherRemark ?? "",
              headTeacherComment: row.headTeacherComment ?? "",
              decision: row.decision ?? "",
            },
            prepare: (values) => {
              const out: Record<string, string> = { studentId: row.student.id };

              for (const key of ["classTeacherRemark", "headTeacherComment", "decision"] as const) {
                if (writes[key]) out[key] = String(values[key] ?? "");
              }

              return { args: { input: { classId: params.classId, period, rows: [out] } } };
            },
            success: "Saved.",
            onDone: reload,
          });
        }

        return (
          <>
            <TermChoice terms={data.terms} value={data.annual ? ANNUAL : (data.term?.id ?? null)} onChange={setChoice} extra={[{ value: ANNUAL, label: "Whole year" }]} />
            {!any ? (
              <Notice tone="info">Only the {w?.classTeacher ?? "class teacher"}, the {w?.headTeacher ?? "head teacher"} and the Director of Studies write these. You can read them.</Notice>
            ) : (
              <Body muted>Tap a student to write their remarks.</Body>
            )}
            <Section title="Students">
              {(data.rows ?? []).map((row) => (
                <Row
                  key={row.student.id}
                  title={`${row.position ? `${row.position}. ` : ""}${row.student.name}`}
                  lines={[
                    row.classTeacherRemark ? `Remark: ${row.classTeacherRemark}` : data.annual ? null : "No remark yet",
                    row.headTeacherComment ? `Comment: ${row.headTeacherComment}` : "No comment yet",
                    data.annual ? `Decision: ${decisions.find((option) => option.value === row.decision)?.label ?? "not decided"}` : null,
                    row.notYetCompetent ? `${row.notYetCompetent} modules not yet competent` : null,
                  ]}
                  right={row.percentage === null ? undefined : <Badge tone="info">{`${mark(row.percentage)}%`}</Badge>}
                  onPress={any ? () => edit(row) : undefined}
                />
              ))}
            </Section>
            {data.reports ? <Downloads area={area} pdf={`studies/classes/${params.classId}/report-cards?period=${period}`} label="Report cards" /> : null}
            <FormModal area={area} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
