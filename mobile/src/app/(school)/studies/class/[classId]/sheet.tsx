import * as DocumentPicker from "expo-document-picker";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Text, TextInput, View } from "react-native";

import { runAction, runUploadAction, type PickedFile } from "../../../../../api/school";
import { fmtNumber } from "../../../../../lib/format";
import { useFrame } from "../../../../../school/frame";
import { Analysis, mark, TermChoice, type MarksAnalysis, type MarksClass, type Term } from "../../../../../school/studies";
import { Button, Choices, Notice } from "../../../../../ui/components";
import { confirmAction, FormModal, useForms } from "../../../../../ui/forms";
import { Badge, Body, Downloads, Empty, notify, Panel, Row, Section, ViewScreen } from "../../../../../ui/kit";
import { colors, space, TOUCH } from "../../../../../ui/theme";

type Test = { id: string; kind: string; title: string; maxScore: number; markCount: number };
type Student = { id: string; name: string; studentNumber: string };
type YearRow = {
  student: Student;
  average: number | null;
  percent: number | null;
  provisional: boolean;
  mayReassess: boolean;
  reassessment: number | null;
};
type Data = {
  physicalClass: MarksClass;
  terms: Term[];
  term: Term;
  subject: { id: string; name: string; code: string | null; maxMarks: number; isActive: boolean; kind: string | null };
  sheet: { id: string; scores: Record<string, number> } | null;
  roster: Student[];
  weights: { maxMarks: number; catPercent: number; scheme: string };
  shares: Record<string, number>;
  tests: Test[];
  gap: string | null;
  canEdit: boolean;
  canAddTests: boolean;
  addChoices: { kind: string; label: string; title: string }[];
  analysis: MarksAnalysis | null;
  year: { academicYearName: string; weight: number; passLine: number; rows: YearRow[] } | null;
};
type Preview =
  | {
      ok: true;
      sheetName: string;
      students: number;
      rosterSize: number;
      filled: { title: string; maxScore: number }[];
      newAssessments: { title: string; kind: string; maxScore: number }[];
      added: number;
      changed: number;
      unchanged: number;
      errors: { row: number; messages: string[] }[];
      errorCount: number;
      ignoredHeaders: string[];
    }
  | { ok: false; error: string };

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** One subject's mark sheet: its tests, the marks for each, the Excel import, and at TVET the year. */
export default function MarkSheet() {
  const params = useLocalSearchParams<{ classId: string; subjectId: string; term?: string }>();
  const { area } = useFrame();
  const forms = useForms();
  const [term, setTerm] = useState<string | undefined>(params.term);
  const [testId, setTestId] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [reassess, setReassess] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);

  return (
    <ViewScreen<Data> area={area} view="studies.sheet" query={{ classId: params.classId, subjectId: params.subjectId, term }} title={(data) => data.subject.name}>
      {(data, reload) => {
        const test = data.tests.find((each) => each.id === testId) ?? data.tests[0] ?? null;
        const scores = data.sheet?.scores ?? {};
        const base = `studies/classes/${params.classId}/subjects/${params.subjectId}`;
        const fields = { classId: params.classId, subjectId: params.subjectId, termId: data.term.id };
        const changed = test
          ? data.roster.filter((student) => {
              const typed = edits[`${test.id}:${student.id}`];
              return typed !== undefined && typed.trim() !== mark(scores[`${test.id}:${student.id}`], 2);
            })
          : [];

        async function saveMarks() {
          if (!test || !data.sheet) return;
          setBusy(true);

          try {
            const result = await runAction(area, "studies.saveMarks", {
              args: {
                input: {
                  sheetId: data.sheet.id,
                  entries: changed.map((student) => ({ assessmentId: test.id, studentId: student.id, score: edits[`${test.id}:${student.id}`]!.trim() })),
                },
              },
            });

            if (!result.ok) {
              Alert.alert("Marks not saved", result.error ?? "Check the marks and try again.");
              return;
            }

            setEdits({});
            notify(`${fmtNumber(changed.length)} marks saved.`);
            await reload();
          } catch (error) {
            Alert.alert("Marks not saved", (error as Error).message);
          } finally {
            setBusy(false);
          }
        }

        async function saveReassessments() {
          const entries = Object.entries(reassess).map(([studentId, percent]) => ({ studentId, percent: percent.trim() }));
          if (entries.length === 0) return;
          setBusy(true);

          try {
            const result = await runAction(area, "studies.saveReassessments", {
              args: { input: { classId: params.classId, subjectId: params.subjectId, entries } },
            });

            if (!result.ok) {
              Alert.alert("Not saved", result.error ?? "Check the percentages and try again.");
              return;
            }

            setReassess({});
            notify("Re-assessments saved.");
            await reload();
          } finally {
            setBusy(false);
          }
        }

        async function chooseFile() {
          const picked = await DocumentPicker.getDocumentAsync({ type: [XLSX], copyToCacheDirectory: true });
          if (picked.canceled || !picked.assets[0]) return;
          const asset = picked.assets[0];
          const chosen = { uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? XLSX };
          setFile(chosen);
          setBusy(true);

          try {
            setPreview((await runUploadAction(area, "studies.marksImportPreview", { file: { field: "file", picked: chosen }, fields })) as unknown as Preview);
          } catch (error) {
            Alert.alert("File not read", (error as Error).message);
          } finally {
            setBusy(false);
          }
        }

        async function commitImport() {
          if (!file) return;
          setBusy(true);

          try {
            const result = await runUploadAction(area, "studies.marksImportCommit", { file: { field: "file", picked: file }, fields });

            if (!result.ok) {
              Alert.alert("Nothing saved", result.error ?? "The file could not be saved.");
              return;
            }

            Alert.alert("Marks uploaded", `${fmtNumber(Number(result.added ?? 0))} added, ${fmtNumber(Number(result.changed ?? 0))} changed${result.created ? `, ${fmtNumber(Number(result.created))} new tests` : ""}.`);
            setFile(null);
            setPreview(null);
            await reload();
          } finally {
            setBusy(false);
          }
        }

        return (
          <>
            <TermChoice terms={data.terms} value={data.term.id} onChange={(value) => { setEdits({}); setTerm(value); }} />
            <Body muted>
              {data.physicalClass.name} · out of {fmtNumber(data.weights.maxMarks)} ·{" "}
              {Object.entries(data.shares).map(([key, share]) => `${key.toUpperCase()} ${share}%`).join(", ")}
            </Body>
            {data.gap ? <Notice tone="warning">{data.gap}</Notice> : null}
            {!data.canEdit ? <Notice tone="info">You can look at these marks; only this subject's teachers and the Director of Studies enter them.</Notice> : null}

            <Section
              title="Tests"
              action={
                data.canAddTests && data.addChoices.length > 0 ? (
                  <Button
                    label="Add test"
                    variant="secondary"
                    onPress={() =>
                      forms.open({
                        title: "Add test",
                        action: "studies.createAssessment",
                        fields: [
                          { name: "kind", label: "Kind", kind: "select", options: data.addChoices.map((choice) => ({ value: choice.kind, label: choice.label })) },
                          { name: "title", label: "Title", kind: "text" },
                          { name: "maxScore", label: "Marked out of", kind: "number" },
                        ],
                        initial: { kind: data.addChoices[0]!.kind, title: data.addChoices[0]!.title, maxScore: "" },
                        prepare: (values) => ({ fields: { ...values, ...fields } }),
                        success: "Test added.",
                        onDone: reload,
                      })
                    }
                  />
                ) : undefined
              }
            >
              {data.tests.length === 0 ? <Empty title="No tests yet">Add a test, then enter its marks here.</Empty> : null}
              {data.tests.map((each) => (
                <Row
                  key={each.id}
                  title={each.title}
                  lines={[`Out of ${fmtNumber(each.maxScore)} · ${fmtNumber(each.markCount)} of ${fmtNumber(data.roster.length)} marked`]}
                  right={each.id === test?.id ? <Badge tone="info">Shown</Badge> : undefined}
                  onPress={() => {
                    setTestId(each.id);

                    if (!data.canEdit) return;

                    Alert.alert(each.title, "Enter its marks below, or change the test.", [
                      { text: "Enter marks", onPress: () => setTestId(each.id) },
                      {
                        text: "Edit test",
                        onPress: () =>
                          forms.open({
                            title: `Edit ${each.title}`,
                            action: "studies.updateAssessment",
                            fields: [
                              { name: "title", label: "Title", kind: "text" },
                              { name: "maxScore", label: "Marked out of", kind: "number" },
                            ],
                            initial: { title: each.title, maxScore: String(each.maxScore) },
                            prepare: (values) => ({ fields: { ...values, assessmentId: each.id } }),
                            onDone: reload,
                          }),
                      },
                      {
                        text: "Delete test",
                        style: "destructive",
                        onPress: () =>
                          confirmAction(area, {
                            title: `Delete ${each.title}?`,
                            message: each.markCount > 0 ? `Its ${fmtNumber(each.markCount)} marks are deleted with it.` : "It has no marks yet.",
                            confirm: "Delete",
                            danger: true,
                            action: "studies.deleteAssessment",
                            fields: { assessmentId: each.id },
                            onDone: reload,
                          }),
                      },
                    ]);
                  }}
                />
              ))}
            </Section>

            {test && data.roster.length > 0 ? (
              <Section title={`Marks for ${test.title}`} sub={`Out of ${fmtNumber(test.maxScore)}. Leave a box empty for no mark.`}>
                {data.tests.length > 1 ? <Choices options={data.tests.map((each) => ({ value: each.id, label: each.title }))} value={test.id} onChange={setTestId} /> : null}
                {data.roster.map((student) => {
                  const key = `${test.id}:${student.id}`;
                  const saved = mark(scores[key], 2);

                  return (
                    <View key={student.id} style={{ flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.xs }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.text, fontSize: 15 }}>{student.name}</Text>
                        <Text style={{ color: colors.muted, fontSize: 12 }}>
                          {student.studentNumber}
                          {data.tests.length > 1
                            ? ` · ${data.tests.filter((other) => other.id !== test.id).map((other) => `${other.title}: ${mark(scores[`${other.id}:${student.id}`], 2) || "–"}`).join(", ")}`
                            : ""}
                        </Text>
                      </View>
                      <TextInput
                        editable={data.canEdit}
                        keyboardType="decimal-pad"
                        value={edits[key] ?? saved}
                        onChangeText={(text) => setEdits((current) => ({ ...current, [key]: text }))}
                        accessibilityLabel={`${student.name}, ${test.title}`}
                        style={{ width: 72, minHeight: TOUCH, borderWidth: 1, borderColor: edits[key] !== undefined && edits[key] !== saved ? colors.primary : colors.border, borderRadius: 8, textAlign: "center", fontSize: 16, color: colors.text, backgroundColor: colors.surface }}
                      />
                    </View>
                  );
                })}
                {data.canEdit ? (
                  <Button label={changed.length > 0 ? `Save ${fmtNumber(changed.length)} marks` : "No changes to save"} busy={busy} disabled={changed.length === 0} onPress={() => void saveMarks()} />
                ) : null}
              </Section>
            ) : null}

            {data.canEdit ? (
              <Section title="Upload marks from Excel" sub="Download the template, fill it in, then upload it. Nothing is saved until every row is right.">
                <Downloads area={area} excel={`${base}/marks-template?term=${data.term.id}`} label="Template" />
                <Button label={file ? `Choose another file (${file.name})` : "Choose the filled file"} variant="secondary" busy={busy} onPress={() => void chooseFile()} />
                {preview && !preview.ok ? <Notice tone="error">{preview.error}</Notice> : null}
                {preview && preview.ok ? (
                  <Panel>
                    <Body>
                      {fmtNumber(preview.students)} of {fmtNumber(preview.rosterSize)} students · {fmtNumber(preview.added)} new marks, {fmtNumber(preview.changed)} changed, {fmtNumber(preview.unchanged)} the same.
                    </Body>
                    {preview.newAssessments.length > 0 ? <Body muted>New tests: {preview.newAssessments.map((each) => `${each.title} /${each.maxScore}`).join(", ")}</Body> : null}
                    {preview.ignoredHeaders.length > 0 ? <Body muted>Columns left out: {preview.ignoredHeaders.join(", ")}</Body> : null}
                    {preview.errorCount > 0 ? (
                      <Notice tone="error">
                        {fmtNumber(preview.errorCount)} rows need correcting:{"\n"}
                        {preview.errors.slice(0, 20).map((issue) => `Row ${issue.row}: ${issue.messages.join(" ")}`).join("\n")}
                      </Notice>
                    ) : (
                      <Button label="Save these marks" busy={busy} onPress={() => void commitImport()} />
                    )}
                  </Panel>
                ) : null}
              </Section>
            ) : null}

            {data.analysis ? <Analysis analysis={data.analysis} /> : null}

            {data.year ? (
              <Section title={`Year ${data.year.academicYearName}`} sub={`Pass line ${data.year.passLine}%. A re-assessment can be entered only below it.`}>
                {data.year.rows.map((row) => (
                  <View key={row.student.id} style={{ flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.xs }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text }}>{row.student.name}</Text>
                      <Text style={{ color: colors.muted, fontSize: 12 }}>
                        Year {row.percent === null ? "–" : `${mark(row.percent)}%`}
                        {row.provisional ? " (so far)" : ""}
                      </Text>
                    </View>
                    {row.mayReassess || row.reassessment !== null ? (
                      <TextInput
                        editable={data.canEdit}
                        keyboardType="number-pad"
                        placeholder="Re-assess %"
                        value={reassess[row.student.id] ?? (row.reassessment === null ? "" : String(row.reassessment))}
                        onChangeText={(text) => setReassess((current) => ({ ...current, [row.student.id]: text }))}
                        style={{ width: 96, minHeight: TOUCH, borderWidth: 1, borderColor: colors.border, borderRadius: 8, textAlign: "center", color: colors.text, backgroundColor: colors.surface }}
                      />
                    ) : null}
                  </View>
                ))}
                {data.canEdit && Object.keys(reassess).length > 0 ? <Button label="Save re-assessments" busy={busy} onPress={() => void saveReassessments()} /> : null}
              </Section>
            ) : null}

            <Downloads area={area} pdf={`${base}/export?term=${data.term.id}&format=pdf`} excel={`${base}/export?term=${data.term.id}`} label="This sheet" />
            <FormModal area={area} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
