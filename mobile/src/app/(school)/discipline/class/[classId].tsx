import { router, useLocalSearchParams } from "expo-router";

import { fmtDate, fmtNumber, isoDay, plural } from "../../../../lib/format";
import { PointsBadge, StandingBadge } from "../../../../school/discipline";
import { useFrame } from "../../../../school/frame";
import { Button, Notice } from "../../../../ui/components";
import { confirmAction, FormModal, kigaliToday, useForms, type FieldSpec } from "../../../../ui/forms";
import { Badge, Downloads, Empty, Row, Section, Stat, StatGrid, ViewScreen } from "../../../../ui/kit";

type Violation = { id: string; name: string; defaultDeduction: number; isActive?: boolean };
type Data = {
  entry: { id: string; name: string; level: string };
  term: { id: string; name: string } | null;
  redLine: number | null;
  startingPoints: number;
  average: number | null;
  roster: { id: string; name: string; studentNumber: string; points: { current: number; deducted: number }; violationCount: number; standing: string }[];
  activeViolations: Violation[];
  classViolations: Violation[];
  classDeductionViolationName: string;
  classDeductions: {
    id: string;
    students: number;
    violationName: string | null;
    occurredAt: string | null;
    points: number | null;
    notes: string | null;
    recordedAt: string;
    recordedBy: string;
    violation: (Violation & { isActive: boolean }) | null;
  }[];
  smsBalance: number | null;
  expelled: { id: string; name: string; studentNumber: string; expelledAt: string; decision: string }[];
  canRecordForClass: boolean;
  offerClassViolation: boolean;
  canText: boolean;
  canUndoExpulsion: boolean;
};

const OTHER_REASON = "other-reason";

/** One class's discipline this term, and recording for the whole class. */
export default function DisciplineClass() {
  const { classId } = useLocalSearchParams<{ classId: string }>();
  const { frame, area } = useFrame();
  const forms = useForms();
  const w = frame?.wording;

  return (
    <ViewScreen<Data> area={area} view="discipline.class" query={{ classId }} title={(data) => data.entry.name}>
      {(data, reload) => {
        const violationOptions = (extra?: Violation & { retired?: boolean }) => [
          ...data.classViolations.map((violation) => ({ value: violation.id, label: `${violation.name} · −${violation.defaultDeduction}` })),
          ...(extra ? [{ value: extra.id, label: `${extra.name} (retired)` }] : []),
          { value: OTHER_REASON, label: "Another reason (write it in the note)" },
        ];
        const recordFields = (withStudents: boolean, extra?: Violation): FieldSpec[] => [
          ...(withStudents
            ? [
                {
                  name: "studentIds",
                  label: "Students",
                  kind: "multiselect" as const,
                  options: data.roster.map((student) => ({ value: student.id, label: student.name, hint: student.studentNumber })),
                  hint: "Untick anyone it does not apply to.",
                },
              ]
            : []),
          { name: "violationId", label: "Violation", kind: "select", options: violationOptions(extra) },
          { name: "occurredAt", label: "Date", kind: "date" },
          { name: "pointsDeducted", label: "Points each", kind: "number" },
          { name: "notes", label: "Note", kind: "multiline", hint: "Needed for another reason, such as Deliberation." },
          ...(withStudents && data.canText
            ? [
                {
                  name: "notifyGuardians",
                  label: "Text each Parent 1",
                  kind: "toggle" as const,
                  hint: data.smsBalance !== null ? `${fmtNumber(data.smsBalance)} SMS left in the wallet.` : undefined,
                },
              ]
            : []),
        ];

        return (
          <>
            {!data.term ? <Notice tone="info">No current term, so no points are being kept.</Notice> : null}
            <StatGrid>
              <Stat label="Students" value={fmtNumber(data.roster.length)} />
              <Stat label="Average points" value={data.average === null ? "—" : `${data.average} / ${data.startingPoints}`} hint={data.term?.name} />
            </StatGrid>

            {data.offerClassViolation ? (
              <Button
                label={`Record for the whole ${w?.class ?? "class"}`}
                onPress={() =>
                  forms.open({
                    title: `Record for ${data.entry.name}`,
                    action: "discipline.recordClass",
                    args: { classId: data.entry.id },
                    fields: recordFields(true),
                    initial: { studentIds: data.roster.map((student) => student.id), occurredAt: kigaliToday() },
                    submitLabel: "Record",
                    confirmRetry: (result) =>
                      typeof result.duplicateKey === "string"
                        ? {
                            title: "Record it again?",
                            message: result.error ?? "This class already has this violation on this date.",
                            confirm: "Record again",
                            fields: { confirmDuplicate: result.duplicateKey },
                          }
                        : result.sms && typeof result.sms === "object"
                          ? {
                              title: "Send the texts?",
                              message: result.error ?? "Texting each Parent 1 uses SMS from the wallet.",
                              confirm: "Record and text",
                              fields: { confirmSms: String((result.sms as { messages: number }).messages) },
                            }
                          : null,
                    onDone: (result) => {
                      void result;
                      void reload();
                    },
                    success: "Recorded for the class.",
                  })
                }
              />
            ) : null}

            <Section title={`Students${data.term ? ` · ${data.term.name}` : ""}`}>
              {data.roster.length === 0 ? (
                <Empty title={`No students in this ${w?.class ?? "class"}`} />
              ) : (
                data.roster.map((student) => (
                  <Row
                    key={student.id}
                    title={student.name}
                    lines={[
                      student.studentNumber,
                      student.violationCount > 0 ? `${plural(student.violationCount, "violation", "violations")} · −${student.points.deducted}` : null,
                    ]}
                    right={
                      <>
                        <StandingBadge standing={student.standing} />
                        <PointsBadge current={student.points.current} startingPoints={data.startingPoints} redLine={data.redLine} />
                      </>
                    }
                    href={data.term ? `/discipline/student/${student.id}` : undefined}
                  />
                ))
              )}
            </Section>

            {data.term && data.roster.length > 0 ? (
              <Section title="Record for one student">
                <Button label="Choose a student and record" variant="secondary" onPress={() => router.push("/students?then=violation")} />
              </Section>
            ) : null}

            {data.canRecordForClass && data.classDeductions.length > 0 ? (
              <Section title={`Recorded for the whole ${w?.class ?? "class"}`}>
                {data.classDeductions.map((deduction) => {
                  const what = deduction.notes ?? deduction.violationName ?? "this";
                  const isReason = deduction.violation?.name === data.classDeductionViolationName;

                  return (
                    <Row
                      key={deduction.id}
                      title={deduction.violationName ?? "Varies"}
                      lines={[
                        deduction.notes,
                        `${deduction.occurredAt ? fmtDate(deduction.occurredAt) : "Dates vary"} · ${deduction.points === null ? "points vary" : `−${deduction.points} each`} · ${plural(deduction.students, "student", "students")}`,
                        `Recorded by ${deduction.recordedBy}`,
                      ]}
                      onPress={() =>
                        forms.open({
                          title: `Edit ${what}`,
                          action: "discipline.editClassDeduction",
                          args: { classDeductionId: deduction.id },
                          fields: recordFields(false, deduction.violation && !isReason && !deduction.violation.isActive ? deduction.violation : undefined),
                          initial: {
                            violationId: isReason ? OTHER_REASON : (deduction.violation?.id ?? ""),
                            occurredAt: isoDay(deduction.occurredAt),
                            pointsDeducted: deduction.points === null ? "" : String(deduction.points),
                            notes: deduction.notes ?? "",
                          },
                          intro: (
                            <Button
                              label="Undo it for every student"
                              variant="danger"
                              onPress={() => {
                                forms.close();
                                confirmAction(area, {
                                  title: `Undo ${what}?`,
                                  message: `Its records are deleted for ${plural(deduction.students, "student", "students")} and their points come back.`,
                                  confirm: "Undo",
                                  danger: true,
                                  action: "discipline.undoClassDeduction",
                                  args: { classDeductionId: deduction.id },
                                  onDone: reload,
                                });
                              }}
                            />
                          ),
                          success: "Changed for every student.",
                          onDone: reload,
                        })
                      }
                    />
                  );
                })}
              </Section>
            ) : null}

            {data.expelled.length > 0 ? (
              <Section title={`Expelled from ${data.entry.name}`}>
                {data.expelled.map((student) => (
                  <Row
                    key={student.id}
                    title={student.name}
                    lines={[student.studentNumber, `${student.decision} on ${fmtDate(student.expelledAt)}`]}
                    right={
                      data.canUndoExpulsion ? (
                        <Button
                          label="Undo"
                          variant="secondary"
                          onPress={() =>
                            confirmAction(area, {
                              title: `Undo ${student.name}'s expulsion?`,
                              message: "Their status goes back to what it was before the expulsion.",
                              confirm: "Undo expulsion",
                              action: "discipline.undoExpulsion",
                              args: { studentId: student.id },
                              onDone: reload,
                            })
                          }
                        />
                      ) : (
                        <Badge tone="danger">Expelled</Badge>
                      )
                    }
                  />
                ))}
              </Section>
            ) : null}

            <Downloads area={area} pdf={`discipline/classes/${data.entry.id}/export?format=pdf`} excel={`discipline/classes/${data.entry.id}/export`} />
            <FormModal area={area} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
