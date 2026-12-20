import { fmtDateTime, fmtNumber } from "../../../lib/format";
import { label, useFrame } from "../../../school/frame";
import { optionsFrom } from "../../../school/options";
import { Button, Notice } from "../../../ui/components";
import { confirmAction, FormModal, useForms, type FieldSpec } from "../../../ui/forms";
import { Badge, Body, Downloads, Row, Section, ViewScreen } from "../../../ui/kit";

type Violation = {
  id: string;
  name: string;
  category: string;
  defaultDeduction: number;
  description: string | null;
  isActive: boolean;
  _count: { disciplineRecords: number };
  decisionType: { id: string; name: string } | null;
};
type DecisionType = {
  id: string;
  name: string;
  description: string | null;
  expelsStudent: boolean;
  needsDates: boolean;
  isActive: boolean;
  _count: { decisions: number };
};
type Data = {
  violations: Violation[];
  settings: { redLine: number | null; changedAt: string | null; changedBy: string | null };
  decisionTypes: DecisionType[];
  offeredDecisions: { id: string; name: string; expelsStudent: boolean }[];
  canManage: boolean;
  canManageList: boolean;
  startingPoints: number;
};

/** The school's violations, red line and decisions, managed as on the website. */
export default function Violations() {
  const { frame, area } = useFrame();
  const forms = useForms();
  const w = frame?.wording;

  return (
    <ViewScreen<Data> area={area} view="discipline.violations" title="Violations">
      {(data, reload) => {
        const violationFields = (current?: Violation): FieldSpec[] => {
          const decisions = data.offeredDecisions.map((decision) => ({ value: decision.id, label: decision.name }));

          if (current?.decisionType && !decisions.some((decision) => decision.value === current.decisionType!.id)) {
            decisions.push({ value: current.decisionType.id, label: `${current.decisionType.name} (retired)` });
          }

          return [
            { name: "name", label: "Violation", kind: "text" },
            { name: "category", label: "Category", kind: "select", options: optionsFrom(frame, "violationCategory") },
            { name: "defaultDeduction", label: "Points it costs", kind: "number", hint: `From 1 to ${data.startingPoints}.` },
            { name: "description", label: "Description", kind: "multiline" },
            { name: "decisionTypeId", label: "Comes with a decision", kind: "select", options: decisions, allowEmpty: "No decision" },
            { name: "isActive", label: "Active (offered when recording)", kind: "toggle" },
          ];
        };
        const decisionFields: FieldSpec[] = [
          { name: "name", label: "Decision", kind: "text" },
          { name: "description", label: "Description", kind: "multiline" },
          { name: "expelsStudent", label: "Expels the student", kind: "toggle", hint: `Ends their ${w?.class ?? "class"} enrolment and sets their status to Expelled.` },
          { name: "needsDates", label: "Needs dates", kind: "toggle", hint: "Such as a suspension's first and last day." },
          { name: "isActive", label: "Active (offered when deciding)", kind: "toggle" },
        ];

        return (
          <>
            <Section
              title="Red line"
              sub={
                data.settings.redLine !== null
                  ? `A student under ${data.settings.redLine} points needs a decision.${data.settings.changedBy ? ` Set by ${data.settings.changedBy}, ${fmtDateTime(data.settings.changedAt)}.` : ""}`
                  : "No red line: decisions are only asked for violations that come with one."
              }
              action={
                data.canManage ? (
                  <Button
                    label="Change"
                    variant="secondary"
                    onPress={() =>
                      forms.open({
                        title: "The red line",
                        action: "discipline.setRedLine",
                        initial: { enabled: data.settings.redLine !== null, redLine: data.settings.redLine === null ? "" : String(data.settings.redLine) },
                        fields: [
                          { name: "enabled", label: "Use a red line", kind: "toggle" },
                          { name: "redLine", label: "Points", kind: "number", hint: `A whole number from 1 to ${data.startingPoints - 1}.` },
                        ],
                        onDone: reload,
                      })
                    }
                  />
                ) : undefined
              }
            />

            <Section
              title="Violations"
              action={
                data.canManageList ? (
                  <Button
                    label="Add violation"
                    onPress={() =>
                      forms.open({
                        title: "Add violation",
                        action: "discipline.createViolation",
                        fields: violationFields(),
                        initial: { category: "BEHAVIOR", isActive: true, defaultDeduction: "2" },
                        success: "Violation added.",
                        onDone: reload,
                      })
                    }
                  />
                ) : undefined
              }
            >
              {data.violations.map((violation) => (
                <Row
                  key={violation.id}
                  muted={!violation.isActive}
                  title={`${violation.name} · −${violation.defaultDeduction}`}
                  lines={[
                    `${label(frame, "violationCategory", violation.category)} · ${fmtNumber(violation._count.disciplineRecords)} recorded`,
                    violation.decisionType ? `Comes with: ${violation.decisionType.name}` : null,
                    violation.description,
                  ]}
                  right={<Badge tone={violation.isActive ? "success" : "neutral"}>{violation.isActive ? "Active" : "Retired"}</Badge>}
                  onPress={
                    data.canManageList
                      ? () =>
                          forms.open({
                            title: `Edit ${violation.name}`,
                            action: "discipline.updateViolation",
                            fields: violationFields(violation),
                            initial: {
                              name: violation.name,
                              category: violation.category,
                              defaultDeduction: String(violation.defaultDeduction),
                              description: violation.description ?? "",
                              decisionTypeId: violation.decisionType?.id ?? "",
                              isActive: violation.isActive,
                            },
                            prepare: (values) => ({ fields: { ...values, violationId: violation.id } }),
                            intro: (
                              <Button
                                label={violation.isActive ? "Retire it instead" : "Make it active again"}
                                variant="secondary"
                                onPress={() => {
                                  forms.close();
                                  confirmAction(area, {
                                    title: violation.isActive ? `Retire ${violation.name}?` : `Make ${violation.name} active?`,
                                    message: violation.isActive
                                      ? "It is no longer offered when recording. Records already made keep it."
                                      : "It is offered again when recording.",
                                    confirm: violation.isActive ? "Retire" : "Make active",
                                    action: "discipline.toggleViolation",
                                    fields: { violationId: violation.id },
                                    onDone: reload,
                                  });
                                }}
                              />
                            ),
                            onDone: reload,
                          })
                      : undefined
                  }
                />
              ))}
              <Downloads area={area} pdf="discipline/violations/download" excel="discipline/violations/export" />
            </Section>

            <Section
              title="Decisions"
              sub="What the school can decide for a student below the red line."
              action={
                data.canManage ? (
                  <Button
                    label="Add decision"
                    variant="secondary"
                    onPress={() =>
                      forms.open({
                        title: "Add decision",
                        action: "discipline.createDecisionType",
                        fields: decisionFields,
                        initial: { isActive: true },
                        success: "Decision added.",
                        onDone: reload,
                      })
                    }
                  />
                ) : undefined
              }
            >
              {data.decisionTypes.length === 0 ? <Body muted>No decisions yet.</Body> : null}
              {data.decisionTypes.map((decision) => (
                <Row
                  key={decision.id}
                  muted={!decision.isActive}
                  title={decision.name}
                  lines={[
                    [decision.expelsStudent ? "Expels the student" : null, decision.needsDates ? "Needs dates" : null].filter(Boolean).join(" · ") || "Recorded only",
                    `${fmtNumber(decision._count.decisions)} taken`,
                    decision.description,
                  ]}
                  right={<Badge tone={decision.isActive ? "success" : "neutral"}>{decision.isActive ? "Active" : "Retired"}</Badge>}
                  onPress={
                    data.canManage
                      ? () =>
                          forms.open({
                            title: `Edit ${decision.name}`,
                            action: "discipline.updateDecisionType",
                            fields: decisionFields,
                            initial: {
                              name: decision.name,
                              description: decision.description ?? "",
                              expelsStudent: decision.expelsStudent,
                              needsDates: decision.needsDates,
                              isActive: decision.isActive,
                            },
                            prepare: (values) => ({ fields: { ...values, decisionTypeId: decision.id } }),
                            intro: (
                              <Button
                                label={decision.isActive ? "Retire it instead" : "Make it active again"}
                                variant="secondary"
                                onPress={() => {
                                  forms.close();
                                  confirmAction(area, {
                                    title: decision.isActive ? `Retire ${decision.name}?` : `Make ${decision.name} active?`,
                                    message: decision.isActive ? "It is no longer offered. Decisions already taken keep it." : "It is offered again.",
                                    confirm: decision.isActive ? "Retire" : "Make active",
                                    action: "discipline.toggleDecisionType",
                                    fields: { decisionTypeId: decision.id, isActive: decision.isActive ? "false" : "true" },
                                    onDone: reload,
                                  });
                                }}
                              />
                            ),
                            onDone: reload,
                          })
                      : undefined
                  }
                />
              ))}
              {!data.canManage ? <Notice tone="info">Administrators and Discipline managers change these.</Notice> : null}
            </Section>
            <FormModal area={area} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
