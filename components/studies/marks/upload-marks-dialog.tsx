"use client";

import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import {
  commitMarksImportAction,
  previewMarksImportAction,
  type MarksImportPreview,
} from "@/app/schools/[schoolId]/(workspace)/studies/classes/marks-import-actions";
import { Callout } from "@/components/shared/callout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { toast } from "@/lib/toast";

/** Mirrors MAX_IMPORT_BYTES so an oversized file is refused before upload. */
const MAX_BYTES = 2 * 1024 * 1024;

type Preview = Extract<MarksImportPreview, { ok: true }>;

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** An assessment the sheet could add: its kind, how the list names it, and the name it would get. */
export type NewAssessmentChoice = { kind: string; label: string; title: string };

/**
 * A subject's marks for the class and term from one Excel file (2026-12-10):
 * choose, check, confirm, as the student import does. The template is for one
 * assessment, chosen first (the user's choice, 2026-12-10): one already on
 * the sheet, or a new one with what it is out of, which the upload adds.
 * "Check file" writes nothing; "Save marks" sends the same file again and the
 * server checks it again from scratch. Any problem stops the whole file. An
 * empty cell leaves a mark as it is.
 */
export function UploadMarksDialog({
  schoolId,
  target,
  subjectName,
  templatePath,
  assessments,
  newChoices,
}: {
  schoolId: string;
  target: { classId: string; subjectId: string; termId: string };
  subjectName: string;
  /** The template route, without its query. */
  templatePath: string;
  /** The assessments on the sheet. */
  assessments: { id: string; title: string; maxScore: number }[];
  /** The assessments it could add: none for a switched-off subject. */
  newChoices: NewAssessmentChoice[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // "test:<id>" or "new:<KIND>".
  const [choice, setChoice] = useState("");
  const [maxScore, setMaxScore] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  // Its own flag, not the transition's: the refresh after a save keeps the
  // transition pending, and the dialog would show "Checking…" when reopened
  // before the page has caught up (seen on the dev server, 2026-12-10).
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const pending = busy !== null;
  const errorRef = useRef<HTMLDivElement>(null);

  function fail(message: string) {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.focus());
  }

  function reset() {
    setChoice("");
    setMaxScore("");
    setFile(null);
    setPreview(null);
    setError(null);
  }

  const newChoice = choice.startsWith("new:") ? newChoices.find((each) => `new:${each.kind}` === choice) : undefined;
  const validMax = /^\d{1,4}$/.test(maxScore) && Number(maxScore) >= 1 && Number(maxScore) <= 1000;
  const termQuery = `term=${encodeURIComponent(target.termId)}`;
  const templateHref = choice.startsWith("test:")
    ? `${templatePath}?${termQuery}&assessment=${encodeURIComponent(choice.slice(5))}`
    : newChoice && validMax
      ? `${templatePath}?${termQuery}&kind=${encodeURIComponent(newChoice.kind)}&max=${Number(maxScore)}`
      : null;

  function formDataFor(selected: File) {
    const formData = new FormData();
    formData.set("file", selected);
    formData.set("classId", target.classId);
    formData.set("subjectId", target.subjectId);
    formData.set("termId", target.termId);
    return formData;
  }

  function onCheck(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPreview(null);

    if (!file) return fail("Choose an Excel file to upload.");
    if (file.size > MAX_BYTES) return fail("That file is larger than 2 MB.");

    setBusy("check");
    startTransition(async () => {
      const result = await previewMarksImportAction(schoolId, formDataFor(file));
      setBusy(null);
      if (!result.ok) return fail(result.error);
      setPreview(result);
    });
  }

  function onSave() {
    if (!file) return;
    setError(null);

    setBusy("save");
    startTransition(async () => {
      const result = await commitMarksImportAction(schoolId, formDataFor(file));
      setBusy(null);
      if (!result.ok) return fail(result.error);

      const parts = [
        result.created > 0 ? `added ${plural(result.created, "assessment")}` : null,
        result.added > 0 ? `${plural(result.added, "new mark")}` : null,
        result.changed > 0 ? `${plural(result.changed, "mark")} changed` : null,
      ].filter(Boolean);
      toast.success(parts.length > 0 ? `${subjectName}: ${parts.join(", ")}.` : `${subjectName}: no marks changed.`);
      setOpen(false);
      reset();
      router.refresh();
    });
  }

  const blocked = preview !== null && preview.errorCount > 0;
  const changes = preview ? preview.added + preview.changed : 0;
  const nothing = preview !== null && !blocked && changes === 0 && preview.newAssessments.length === 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Not while a check or a save is running: the result would be lost.
        if (!next && pending) return;
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline">
            <Upload /> Upload marks
          </Button>
        }
      />

      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Upload {subjectName} marks</DialogTitle>
          <DialogDescription>
            Choose the assessment and download its template: the class&apos;s students with one column for its marks.
            Students are matched by Student ID, and an empty cell leaves the mark as it is. Save any changes on this
            page first.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-[1fr_7rem]">
            <div className="space-y-1.5">
              <Label htmlFor="upload-marks-assessment">Assessment</Label>
              <NativeSelect
                id="upload-marks-assessment"
                value={choice}
                disabled={pending}
                onChange={(event) => setChoice(event.currentTarget.value)}
              >
                <option value="" disabled>
                  Choose an assessment
                </option>
                {assessments.length > 0 ? (
                  <optgroup label="On the mark sheet">
                    {assessments.map((test) => (
                      <option key={test.id} value={`test:${test.id}`}>
                        {test.title} /{test.maxScore}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {newChoices.length > 0 ? (
                  <optgroup label="New">
                    {newChoices.map((each) => (
                      <option key={each.kind} value={`new:${each.kind}`}>
                        {each.label} ({each.title})
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </NativeSelect>
            </div>
            {newChoice ? (
              <div className="space-y-1.5">
                <Label htmlFor="upload-marks-max">Out of</Label>
                <Input
                  id="upload-marks-max"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1000}
                  value={maxScore}
                  disabled={pending}
                  aria-invalid={maxScore !== "" && !validMax}
                  onChange={(event) => setMaxScore(event.currentTarget.value)}
                />
              </div>
            ) : null}
          </div>
          {newChoice ? (
            <p className="text-xs text-muted-foreground">
              {newChoice.title} is added to the mark sheet when you upload the file with marks in it.
            </p>
          ) : null}
          {templateHref ? (
            <Button variant="outline" nativeButton={false} render={<a href={templateHref} download />}>
              <Download /> Download template
            </Button>
          ) : (
            <Button variant="outline" disabled>
              <Download /> Download template
            </Button>
          )}
        </div>

        <form onSubmit={onCheck} noValidate className="space-y-2">
          <Label htmlFor="upload-marks-file">Filled-in file (.xlsx)</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="upload-marks-file"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => {
                setFile(event.currentTarget.files?.[0] ?? null);
                // A different file needs its own check before it can be saved.
                setPreview(null);
                setError(null);
              }}
            />
            <Button
              type="submit"
              variant="outline"
              disabled={!file || busy === "save"}
              pending={busy === "check"}
              pendingLabel="Checking…"
            >
              <FileSpreadsheet />
              Check file
            </Button>
          </div>
        </form>

        {preview ? (
          <div className="space-y-3" aria-live="polite">
            <p className="text-sm">
              <span className="font-medium">{plural(preview.students, "student")}</span> of {preview.rosterSize} read
              from the “{preview.sheetName}” sheet
              {blocked ? (
                <>
                  {" · "}
                  <span className="font-medium text-danger-strong">{plural(preview.errorCount, "problem")} to fix</span>
                </>
              ) : null}
            </p>

            {!blocked ? (
              <ul className="space-y-1 text-sm">
                <li>
                  <span className="font-medium text-success-strong">{plural(preview.added, "new mark")}</span>
                  {" · "}
                  <span className="font-medium">{plural(preview.changed, "mark")} changed</span>
                  {" · "}
                  <span className="text-muted-foreground">{preview.unchanged} unchanged</span>
                </li>
                {preview.filled.length > 0 ? (
                  <li className="text-muted-foreground">
                    Assessments filled: {preview.filled.map((test) => `${test.title} /${test.maxScore}`).join(", ")}
                  </li>
                ) : null}
                {preview.newAssessments.length > 0 ? (
                  <li>
                    <span className="font-medium">New assessments:</span>{" "}
                    {preview.newAssessments.map((test) => `${test.title} (${test.kind}, out of ${test.maxScore})`).join(", ")}
                  </li>
                ) : null}
              </ul>
            ) : null}

            {preview.ignoredHeaders.length > 0 ? (
              <p className="text-xs text-muted-foreground">Columns not read: {preview.ignoredHeaders.join(", ")}.</p>
            ) : null}

            {blocked ? (
              <div className="space-y-2 rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger-strong">
                <p className="font-medium">Fix these, then check the file again. Nothing is saved until all are fixed.</p>
                <ul className="max-h-48 space-y-1 overflow-y-auto">
                  {preview.errors.map((issue, index) => (
                    <li key={`${issue.row}-${index}`}>
                      {issue.row > 0 ? <span className="font-medium tabular-nums">Row {issue.row}: </span> : null}
                      {issue.messages.join(" ")}
                    </li>
                  ))}
                </ul>
                {preview.errorCount > preview.errors.length ? (
                  <p className="text-xs">and {preview.errorCount - preview.errors.length} more.</p>
                ) : null}
              </div>
            ) : null}

            {nothing ? <Callout tone="info">The file changes no marks.</Callout> : null}
          </div>
        ) : null}

        {error ? (
          <div ref={errorRef} tabIndex={-1} className="rounded-lg outline-none">
            <Callout tone="danger" role="alert">
              {error}
            </Callout>
          </div>
        ) : null}

        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>Cancel</DialogClose>
          <Button
            type="button"
            onClick={onSave}
            disabled={!preview || blocked || nothing || busy === "check"}
            pending={busy === "save"}
            pendingLabel="Saving…"
          >
            <Upload />
            {preview && !blocked && !nothing ? `Save ${plural(changes, "mark")}` : "Save marks"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
