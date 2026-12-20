import * as DocumentPicker from "expo-document-picker";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";

import { runUploadAction, type PickedFile } from "../../../api/school";
import { fmtNumber } from "../../../lib/format";
import { useFrame } from "../../../school/frame";
import { Button, Notice, Screen } from "../../../ui/components";
import { Body, Downloads, Heading, notify, Panel, Row, Section } from "../../../ui/kit";

type Issue = { row: number; messages: string[] };
type Preview = {
  ok: boolean;
  error?: string;
  sheetName: string;
  total: number;
  valid: number;
  errors: Issue[];
  errorCount: number;
  warnings: Issue[];
  warningCount: number;
  sample: { row: number; name: string; gender: string; dateOfBirth: string; parent1Phone: string | null; registeredAs: string | null }[];
  ignoredHeaders: string[];
  target: { className: string; toRegister: number; toMove: number; alreadyIn: number; capacityNote: string | null } | null;
};

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * A System Monitor's Excel import of students, to the school or one class,
 * through the website's own preview and import actions: nothing is saved
 * until the preview is clean and Import is pressed.
 */
export default function ImportStudents() {
  const { classId, className } = useLocalSearchParams<{ classId?: string; className?: string }>();
  const { area } = useFrame();
  const [file, setFile] = useState<PickedFile | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const fields = classId ? { classId } : {};

  async function choose() {
    const result = await DocumentPicker.getDocumentAsync({ type: [XLSX], copyToCacheDirectory: true });

    if (result.canceled || !result.assets[0]) return;

    const asset = result.assets[0];
    const picked = { uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? XLSX };
    setFile(picked);
    setPreview(null);
    setBusy(true);

    try {
      setPreview(await runUploadAction<Preview>(area, "students.importPreview", { file: { field: "file", picked }, fields }));
    } catch (error) {
      Alert.alert("Could not read the file", (error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!file) return;

    setBusy(true);

    try {
      const result = await runUploadAction(area, "students.importCommit", { file: { field: "file", picked: file }, fields });

      if (!result.ok) {
        Alert.alert("Not imported", result.error ?? "The import did not go through.");
        return;
      }

      notify(`Imported ${fmtNumber(Number(result.created ?? 0))} new students${result.moved ? ` and moved ${fmtNumber(Number(result.moved))}` : ""}.`);
      router.back();
    } catch (error) {
      Alert.alert("Not imported", (error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Heading sub={className ? `Into ${className}` : "Into the school's students list"}>Import students from Excel</Heading>
      <Body muted>Use the school's template. Every row is checked first; nothing is saved until you press Import.</Body>
      <Downloads area={area} label="Template" excel={`students/import/template${classId ? `?classId=${classId}` : ""}`} />
      <Button label={file ? `Choose another file (${file.name})` : "Choose the Excel file"} busy={busy && !preview} onPress={choose} />

      {preview && !preview.ok ? <Notice tone="error">{preview.error ?? "That file could not be read."}</Notice> : null}

      {preview && preview.ok ? (
        <>
          <Panel>
            <Body>
              Sheet “{preview.sheetName}”: {fmtNumber(preview.total)} rows, {fmtNumber(preview.valid)} ready to import.
            </Body>
            {preview.target ? (
              <Body muted>
                {fmtNumber(preview.target.toRegister)} to register, {fmtNumber(preview.target.toMove)} to move in,{" "}
                {fmtNumber(preview.target.alreadyIn)} already in {preview.target.className}.
              </Body>
            ) : null}
            {preview.target?.capacityNote ? <Notice tone="warning">{preview.target.capacityNote}</Notice> : null}
            {preview.ignoredHeaders.length > 0 ? <Body muted>Columns ignored: {preview.ignoredHeaders.join(", ")}.</Body> : null}
          </Panel>

          {preview.errorCount > 0 ? (
            <Section title={`${fmtNumber(preview.errorCount)} rows to fix first`} sub="Fix them in the file, then choose it again.">
              {preview.errors.map((issue) => (
                <Row key={`e${issue.row}`} title={`Row ${issue.row}`} lines={issue.messages} />
              ))}
            </Section>
          ) : null}
          {preview.warningCount > 0 ? (
            <Section title={`${fmtNumber(preview.warningCount)} rows worth a look`}>
              {preview.warnings.map((issue) => (
                <Row key={`w${issue.row}`} title={`Row ${issue.row}`} lines={issue.messages} />
              ))}
            </Section>
          ) : null}
          {preview.sample.length > 0 ? (
            <Section title="First rows">
              {preview.sample.map((row) => (
                <Row
                  key={row.row}
                  title={row.name}
                  lines={[`Row ${row.row} · ${row.gender || "No gender"} · ${row.dateOfBirth || "No date of birth"}`, row.registeredAs ? `Already registered as ${row.registeredAs}` : null]}
                />
              ))}
            </Section>
          ) : null}

          {preview.errorCount === 0 && preview.valid > 0 ? (
            <Button label={`Import ${fmtNumber(preview.valid)} students`} busy={busy} onPress={commit} />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
