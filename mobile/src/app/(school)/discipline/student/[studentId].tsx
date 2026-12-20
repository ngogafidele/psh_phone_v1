import { router, useLocalSearchParams } from "expo-router";
import { Alert } from "react-native";

import { fmtDate, fmtDateTime, isoDay, plural } from "../../../../lib/format";
import { PointsBadge, showTexts, SMS_LABEL, smsTone, StandingBadge, withTextEditor } from "../../../../school/discipline";
import { label, useFrame } from "../../../../school/frame";
import { Button, Notice } from "../../../../ui/components";
import { confirmAction, FormModal, quickAction, useForms, type FieldSpec } from "../../../../ui/forms";
import { Badge, Body, Downloads, Heading, Inline, Panel, Row, Section, Stat, StatGrid, ViewScreen } from "../../../../ui/kit";

type Sms = { id: string; status: string; toPhone?: string; failureReason?: string | null };
type RecordRow = {
  id: string;
  occurredAt: string;
  createdAt: string;
  pointsDeducted: number;
  notes: string | null;
  classDeductionId: string | null;
  violation: { id: string; name: string; category: string; defaultDeduction: number; isActive: boolean };
  recordedBy: { id: string; name: string };
  proposedDecisionType: { id: string; name: string } | null;
  decisions: { id: string; decisionType: { name: string } }[];
  edits: {
    id: string;
    editedAt: string;
    editedBy: { name: string };
    violationBefore: { name: string } | null;
    violationAfter: { name: string } | null;
    pointsBefore: number | null;
    pointsAfter: number | null;
    notesBefore: string | null;
    notesAfter: string | null;
  }[];
  smsMessages: Sms[];
};
type Decision = {
  id: string;
  termId: string;
  pointsAtDecision: number;
  redLineAtDecision: number | null;
  expelledStudent: boolean;
  startsOn: string | null;
  endsOn: string | null;
  notes: string | null;
  decidedAt: string;
  decisionType: { name: string };
  term: { name: string; academicYear: { name: string } };
  decidedBy: { name: string };
  disciplineRecord: { occurredAt: string; violation: { name: string } } | null;
  smsMessages: Sms[];
};
type Data = {
  student: { id: string; name: string; studentNumber: string; status: string; parent1Phone: string | null };
  currentClass: { id: string; name: string } | null;
  records: RecordRow[];
  points: { current: number; deducted: number };
  term: { id: string; name: string };
  redLine: number | null;
  startingPoints: number;
  violations: { id: string; name: string; defaultDeduction: number }[];
  termHistory: { id: string; name: string; isCurrent: boolean; points: { current: number }; violationCount: number }[];
  reportTerms: { id: string; name: string; academicYearName: string; isCurrent: boolean }[];
  smsBalance: number | null;
  decisions: Decision[];
  decisionTypes: { id: string; name: string; description: string | null; expelsStudent: boolean; needsDates: boolean }[];
  proposals: { recordId: string; violationName: string; occurredAt: string; decisionTypeId: string; decisionName: string }[];
  hasParent1Phone: boolean;
  lineStanding: string;
  standing: string;
  expelled: boolean;
  expulsion: Decision | null;
  currentUserId: string;
  canText: boolean;
  canResend: boolean;
  canEditSms: boolean;
  canDecide: boolean;
  canTakeDecision: boolean;
  canDelete: boolean;
  isMonitor: boolean;
};

/** One student's discipline: points, records, decisions and earlier terms. */
export default function StudentDiscipline() {
  const { studentId } = useLocalSearchParams<{ studentId: string }>();
  const { frame, area } = useFrame();
  const forms = useForms();
  const w = frame?.wording;

  return (
    <ViewScreen<Data> area={area} view="discipline.student" query={{ studentId }} title={(data) => data.student.name}>
      {(data, reload) => {
        const s = data.student;
        const decisionForm = (forRecord?: Data["proposals"][number]) => {
          const fields: FieldSpec[] = [
            {
              name: "decisionTypeId",
              label: "Decision",
              kind: "select",
              options: data.decisionTypes.map((type) => ({
                value: type.id,
                label: type.name,
                hint: [type.expelsStudent ? "Expels the student" : null, type.needsDates ? "Needs dates" : null, type.description].filter(Boolean).join(" · "),
              })),
            },
            { name: "startsOn", label: "First day", kind: "date", hint: "For a decision that needs dates." },
            { name: "endsOn", label: "Last day", kind: "date" },
            { name: "notes", label: "Notes", kind: "multiline" },
            ...(data.canText && data.hasParent1Phone
              ? [{ name: "notifyGuardian", label: "Text Parent 1", kind: "toggle" as const, hint: data.smsBalance !== null ? `${data.smsBalance} SMS left.` : undefined }]
              : []),
          ];

          forms.open({
            title: forRecord ? `Decision for ${forRecord.violationName}` : `Take a decision for ${s.name}`,
            action: "discipline.recordDecision",
            fields,
            initial: { decisionTypeId: forRecord?.decisionTypeId ?? "" },
            intro: (
              <Notice tone="info">
                {s.name} has {data.points.current} points in {data.term.name}
                {data.redLine !== null ? `; the red line is ${data.redLine}` : ""}. An expulsion ends their {w?.class ?? "class"} enrolment.
              </Notice>
            ),
            prepare: (values) => ({
              fields: {
                studentId: s.id,
                decisionTypeId: String(values.decisionTypeId ?? ""),
                recordId: forRecord?.recordId,
                startsOn: String(values.startsOn ?? ""),
                endsOn: String(values.endsOn ?? ""),
                notes: String(values.notes ?? ""),
                // This action reads "true", as the website's form sends it.
                notifyGuardian: values.notifyGuardian === true ? "true" : undefined,
              },
            }),
            submitLabel: "Take decision",
            success: "Decision taken.",
            onDone: reload,
          });
        };

        return (
          <>
            <Heading sub={`${s.studentNumber}${data.currentClass ? ` · ${data.currentClass.name}` : ""}`}>{s.name}</Heading>
            {data.expelled ? (
              <Notice tone="error">
                Expelled.{" "}
                {data.expulsion
                  ? `By ${data.expulsion.decisionType.name} on ${fmtDate(data.expulsion.decidedAt)}, decided by ${data.expulsion.decidedBy.name}.`
                  : ""}
              </Notice>
            ) : null}
            <StatGrid>
              <Stat label={`Points · ${data.term.name}`} value={`${data.points.current} / ${data.startingPoints}`} tone={data.redLine !== null && data.points.current < data.redLine ? "danger" : undefined} />
              <Stat label="Deducted" value={data.points.deducted > 0 ? `−${data.points.deducted}` : "0"} />
            </StatGrid>
            <StandingBadge standing={data.standing} />

            <Inline>
              {!data.expelled ? <Button label="Record a violation" onPress={() => router.push(`/discipline/new?studentId=${s.id}&studentName=${encodeURIComponent(s.name)}`)} /> : null}
              {data.canTakeDecision ? <Button label="Take a decision" variant={data.lineStanding === "decided" ? "secondary" : "primary"} onPress={() => decisionForm()} /> : null}
              {data.canDecide && data.expelled ? (
                <Button
                  label="Undo expulsion"
                  variant="secondary"
                  onPress={() =>
                    confirmAction(area, {
                      title: `Undo ${s.name}'s expulsion?`,
                      message: "Their status goes back to what it was before. The decision stays in the history.",
                      confirm: "Undo expulsion",
                      action: "discipline.undoExpulsion",
                      args: { studentId: s.id },
                      onDone: reload,
                    })
                  }
                />
              ) : null}
            </Inline>

            {data.proposals.length > 0 ? (
              <Section title="Decisions to take" sub="Violations that came with a decision no decision answers yet.">
                {data.proposals.map((proposal) => (
                  <Row
                    key={proposal.recordId}
                    title={proposal.decisionName}
                    lines={[`For ${proposal.violationName} on ${fmtDate(proposal.occurredAt)}`]}
                    right={data.canDecide && !data.expelled ? <Button label="Decide" variant="secondary" onPress={() => decisionForm(proposal)} /> : undefined}
                  />
                ))}
              </Section>
            ) : null}

            <Section title={`Records · ${data.term.name}`}>
              {data.records.length === 0 ? <Body muted>No violations this term.</Body> : null}
              {data.records.map((record) => {
                const latest = record.smsMessages[0] ?? null;
                const canEdit = data.canEditSms || record.recordedBy.id === data.currentUserId;

                return (
                  <Panel key={record.id}>
                    <Row
                      title={`${record.violation.name} · ${record.pointsDeducted > 0 ? `−${record.pointsDeducted}` : "0"}`}
                      lines={[
                        `${fmtDate(record.occurredAt)} · ${label(frame, "violationCategory", record.violation.category)} · by ${record.recordedBy.name}`,
                        record.notes,
                        record.classDeductionId ? `Recorded for the whole ${w?.class ?? "class"}` : null,
                        record.decisions[0] ? `Decided: ${record.decisions[0].decisionType.name}` : record.proposedDecisionType ? `Decision to take: ${record.proposedDecisionType.name}` : null,
                      ]}
                      right={latest ? <Badge tone={smsTone(latest.status)}>{`SMS ${SMS_LABEL[latest.status] ?? latest.status}`}</Badge> : undefined}
                    />
                    <Inline>
                      {canEdit ? (
                        <Button
                          label="Edit"
                          variant="secondary"
                          onPress={() =>
                            forms.open({
                              title: `Edit ${record.violation.name}`,
                              action: "discipline.editRecord",
                              fields: [
                                {
                                  name: "violationId",
                                  label: "Violation",
                                  kind: "select",
                                  options: [
                                    ...data.violations.map((violation) => ({ value: violation.id, label: `${violation.name} · −${violation.defaultDeduction}` })),
                                    ...(record.violation.isActive ? [] : [{ value: record.violation.id, label: `${record.violation.name} (retired)` }]),
                                  ],
                                },
                                { name: "occurredAt", label: "Date", kind: "date" },
                                { name: "pointsDeducted", label: "Points", kind: "number" },
                                { name: "notes", label: "Note", kind: "multiline" },
                                ...(data.canText && data.hasParent1Phone && record.smsMessages.length > 0
                                  ? [{ name: "notifyGuardian", label: "Text Parent 1 the correction", kind: "toggle" as const }]
                                  : []),
                              ],
                              initial: {
                                violationId: record.violation.id,
                                occurredAt: isoDay(record.occurredAt),
                                pointsDeducted: String(record.pointsDeducted),
                                notes: record.notes ?? "",
                              },
                              prepare: (values) => ({ fields: { ...values, recordId: record.id } }),
                              success: "Record changed.",
                              onDone: reload,
                            })
                          }
                        />
                      ) : null}
                      {data.canDelete ? (
                        <Button
                          label="Delete"
                          variant="secondary"
                          onPress={() =>
                            confirmAction(area, {
                              title: `Delete this ${record.violation.name} record?`,
                              message: `${record.pointsDeducted > 0 ? `Its ${plural(record.pointsDeducted, "point comes", "points come")} back to ${s.name} at once, and it` : "It"} leaves every list.${data.isMonitor ? " You can restore it from Deleted." : ""}`,
                              confirm: "Delete record",
                              danger: true,
                              action: "discipline.deleteRecord",
                              args: { recordId: record.id },
                              onDone: reload,
                            })
                          }
                        />
                      ) : null}
                      {latest && data.canText && latest.status === "SENT" ? (
                        <Button
                          label="Check delivery"
                          variant="secondary"
                          onPress={() => quickAction(area, "messaging.checkDelivery", { args: { smsMessageId: latest.id } }, "Checked.").then(reload)}
                        />
                      ) : null}
                      {latest && data.canText && data.canResend && latest.status === "FAILED" ? (
                        <Button
                          label="Send again"
                          variant="secondary"
                          onPress={() =>
                            data.canEditSms
                              ? withTextEditor(area, forms.open, {
                                  preview: { action: "notices.previewResend", args: { disciplineRecordId: record.id } },
                                  title: "Send the text again",
                                  action: "discipline.resendNotice",
                                  args: { disciplineRecordId: record.id },
                                  submitLabel: "Send",
                                  success: "Text sent again.",
                                  onDone: reload,
                                })
                              : quickAction(area, "discipline.resendNotice", { args: { disciplineRecordId: record.id } }, "Text sent again.").then(reload)
                          }
                        />
                      ) : null}
                      {latest && data.canEditSms ? (
                        <Button label="See the texts" variant="secondary" onPress={() => showTexts(area, { disciplineRecordId: record.id })} />
                      ) : null}
                      {data.isMonitor && record.edits.length > 0 ? (
                        <Button
                          label="History"
                          variant="secondary"
                          onPress={() =>
                            Alert.alert(
                              "Changes to this record",
                              [`Recorded by ${record.recordedBy.name}, ${fmtDateTime(record.createdAt)}.`]
                                .concat(
                                  record.edits.map(
                                    (edit) =>
                                      `${fmtDateTime(edit.editedAt)}, ${edit.editedBy.name}: ${[
                                        edit.violationBefore || edit.violationAfter ? `${edit.violationBefore?.name ?? "—"} → ${edit.violationAfter?.name ?? "—"}` : null,
                                        edit.pointsBefore !== null || edit.pointsAfter !== null ? `points ${edit.pointsBefore ?? "—"} → ${edit.pointsAfter ?? "—"}` : null,
                                        edit.notesBefore !== edit.notesAfter ? `note “${edit.notesBefore ?? ""}” → “${edit.notesAfter ?? ""}”` : null,
                                      ]
                                        .filter(Boolean)
                                        .join("; ")}`,
                                  ),
                                )
                                .join("\n\n"),
                            )
                          }
                        />
                      ) : null}
                    </Inline>
                  </Panel>
                );
              })}
            </Section>

            <Section title="Decisions">
              {data.decisions.length === 0 ? <Body muted>No decisions taken.</Body> : null}
              {data.decisions.map((decision) => {
                const latest = decision.smsMessages[0] ?? null;
                const mayText = data.canDecide && data.canText && (latest === null || (latest.status === "FAILED" && data.canResend));

                return (
                  <Panel key={decision.id}>
                    <Row
                      title={decision.decisionType.name}
                      lines={[
                        `${decision.term.name} ${decision.term.academicYear.name}${decision.startsOn && decision.endsOn ? ` · ${fmtDate(decision.startsOn)} to ${fmtDate(decision.endsOn)}` : ""}`,
                        decision.disciplineRecord ? `For ${decision.disciplineRecord.violation.name} on ${fmtDate(decision.disciplineRecord.occurredAt)}` : null,
                        `${decision.pointsAtDecision} points then${decision.redLineAtDecision !== null ? ` · line ${decision.redLineAtDecision}` : ""}`,
                        `${fmtDate(decision.decidedAt)} · ${decision.decidedBy.name}`,
                        decision.notes,
                      ]}
                      right={decision.expelledStudent ? <Badge tone="danger">Expelled</Badge> : latest ? <Badge tone={smsTone(latest.status)}>{`SMS ${SMS_LABEL[latest.status] ?? latest.status}`}</Badge> : undefined}
                    />
                    <Inline>
                      {latest && data.canText && latest.status === "SENT" ? (
                        <Button label="Check delivery" variant="secondary" onPress={() => quickAction(area, "messaging.checkDelivery", { args: { smsMessageId: latest.id } }, "Checked.").then(reload)} />
                      ) : null}
                      {mayText ? (
                        <Button
                          label={latest ? "Text again" : "Text Parent 1"}
                          variant="secondary"
                          onPress={() =>
                            data.canEditSms
                              ? withTextEditor(area, forms.open, {
                                  preview: { action: "notices.previewDecisionText", args: { decisionId: decision.id } },
                                  title: "Text Parent 1 about this decision",
                                  action: "discipline.textDecisionParent",
                                  fields: { decisionId: decision.id },
                                  submitLabel: "Send",
                                  success: "Text sent.",
                                  onDone: reload,
                                })
                              : quickAction(area, "discipline.textDecisionParent", { fields: { decisionId: decision.id } }, "Text sent.").then(reload)
                          }
                        />
                      ) : null}
                      {latest && data.canEditSms ? (
                        <Button label="See the texts" variant="secondary" onPress={() => showTexts(area, { disciplineDecisionId: decision.id })} />
                      ) : null}
                      {data.canDecide ? (
                        <Button
                          label="Delete"
                          variant="secondary"
                          onPress={() =>
                            confirmAction(area, {
                              title: `Delete this ${decision.decisionType.name}?`,
                              message: decision.expelledStudent ? `${s.name}'s status goes back to what it was before the expulsion.` : "It leaves the student's record.",
                              confirm: "Delete decision",
                              danger: true,
                              action: "discipline.deleteDecision",
                              args: { decisionId: decision.id },
                              onDone: reload,
                            })
                          }
                        />
                      ) : null}
                    </Inline>
                  </Panel>
                );
              })}
            </Section>

            <Section title="Earlier terms">
              {data.termHistory.map((term) => (
                <Row
                  key={term.id}
                  title={`${term.name}${term.isCurrent ? " (current)" : ""}`}
                  lines={[plural(term.violationCount, "violation", "violations")]}
                  right={<PointsBadge current={term.points.current} startingPoints={data.startingPoints} />}
                />
              ))}
            </Section>

            <Section title="Conduct report">
              {data.reportTerms.map((term) => (
                <Panel key={term.id}>
                  <Body>
                    {term.name} {term.academicYearName}
                    {term.isCurrent ? " (current)" : ""}
                  </Body>
                  <Downloads area={area} label="Report" pdf={`discipline/students/${s.id}/report?term=${term.id}`} />
                </Panel>
              ))}
              <Downloads area={area} pdf={`discipline/students/${s.id}/export?format=pdf`} excel={`discipline/students/${s.id}/export`} />
            </Section>
            <FormModal area={area} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
