"use client";

import { FileSpreadsheet, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import {
  commitStudentImportAction,
  previewStudentImportAction,
  type ImportPreviewResult,
  type ImportRowIssue,
} from "@/app/schools/[schoolId]/(workspace)/students/import/actions";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/shared/callout";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Wording } from "@/lib/wording";

/** Mirrors MAX_IMPORT_BYTES so an oversized file is refused before upload. */
const MAX_BYTES = 2 * 1024 * 1024;

type Preview = Extract<ImportPreviewResult, { ok: true }>;

/**
 * Registers many students from one Excel file: choose, check, confirm.
 *
 * "Check file" asks the server what would happen and writes nothing. "Import"
 * sends the same file again and the server checks it again from scratch — the
 * preview shown here is for the person, never evidence for the server. Any
 * invalid row blocks the whole file, so there is no partial import to untangle.
 *
 * Given a class, it imports into that class: new students are registered and
 * enrolled, and registered students the file names are moved in.
 */
export function ImportStudentsDialog({
  schoolId,
  target,
  wording,
}: {
  schoolId: string;
  /** The class to import into, from its class page. */
  target?: { id: string; name: string };
  wording: Wording;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const errorRef = useRef<HTMLDivElement>(null);

  // An error shows by the buttons and takes focus, so it is seen even below a
  // long preview on a phone (IM-01).
  function fail(message: string) {
    setError(message);
    requestAnimationFrame(() => errorRef.current?.focus());
  }

  function reset() {
    setFile(null);
    setPreview(null);
    setError(null);
  }

  function formDataFor(selected: File) {
    const formData = new FormData();
    formData.set("file", selected);
    if (target) formData.set("classId", target.id);
    return formData;
  }

  function onCheck(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPreview(null);

    if (!file) {
      fail("Choose an Excel file to import.");
      return;
    }

    if (file.size > MAX_BYTES) {
      fail("That file is larger than 2 MB. Split it into smaller files.");
      return;
    }

    startTransition(async () => {
      const result = await previewStudentImportAction(schoolId, formDataFor(file));

      if (!result.ok) {
        fail(result.error);
        return;
      }

      setPreview(result);
    });
  }

  function onImport() {
    if (!file) return;
    setError(null);

    startTransition(async () => {
      const result = await commitStudentImportAction(schoolId, formDataFor(file));

      if (!result.ok) {
        fail(result.error);
        return;
      }

      const registered =
        result.created === 0
          ? null
          : result.created === 1
            ? `Registered 1 student (${result.firstNumber})`
            : `Registered ${result.created} students (${result.firstNumber} – ${result.lastNumber})`;
      const moved =
        result.moved === 0
          ? null
          : `moved ${result.moved} registered ${result.moved === 1 ? "student" : "students"} in`;

      toast.success(
        target
          ? `${[registered, moved].filter(Boolean).join(" and ")} — ${target.name}.`
          : `${registered}.`,
      );
      setOpen(false);
      reset();
      router.refresh();
    });
  }

  const blocked = preview !== null && preview.errorCount > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Not while a check or an import is running: the result would be lost (IM-02).
        if (!next && pending) return;
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline">
            <Upload /> Import from Excel
          </Button>
        }
      />

      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {target ? `Import students into ${target.name}` : "Import students from Excel"}
          </DialogTitle>
          <DialogDescription>
            {target
              ? `One student per row. New students are registered, with IDs assigned in order, and enrolled in this ${wording.class}; a student already registered here is moved into it instead.`
              : `One student per row. Student IDs are assigned automatically, in order; placing students in ${wording.aClass} is done afterwards from the ${wording.class} page.`}{" "}
            <a
              href={`/schools/${schoolId}/students/import/template`}
              download
              className="font-medium text-primary underline underline-offset-3"
            >
              Download the template
            </a>
            .
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onCheck} noValidate className="space-y-2">
          <Label htmlFor="import-students-file">Excel file (.xlsx)</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="import-students-file"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => {
                setFile(event.currentTarget.files?.[0] ?? null);
                // A different file needs its own check before it can import.
                setPreview(null);
                setError(null);
              }}
            />
            <Button
              type="submit"
              variant="outline"
              disabled={!file || (pending && Boolean(preview))}
              pending={pending && !preview}
              pendingLabel="Checking…"
            >
              <FileSpreadsheet />
              Check file
            </Button>
          </div>
        </form>

        {preview ? (
          <div className="space-y-4" aria-live="polite">
            <p className="text-sm">
              <span className="font-medium">{preview.total}</span>{" "}
              {preview.total === 1 ? "row" : "rows"} read from the “
              {preview.sheetName}” sheet ·{" "}
              <span className="font-medium text-success-strong">
                {preview.valid} ready
              </span>
              {preview.errorCount > 0 ? (
                <>
                  {" · "}
                  <span className="font-medium text-danger-strong">
                    {preview.errorCount} to fix
                  </span>
                </>
              ) : null}
            </p>

            {preview.target ? (
              <p className="text-sm text-muted-foreground">
                {preview.target.toRegister} new{" "}
                {preview.target.toRegister === 1 ? "student" : "students"} to register
                {" · "}
                {preview.target.toMove} already registered, moving in
                {preview.target.alreadyIn > 0
                  ? ` · ${preview.target.alreadyIn} already in this ${wording.class}`
                  : ""}
              </p>
            ) : null}

            {preview.target?.capacityNote ? (
              <p
                role="status"
                className="rounded-lg border border-warning/25 bg-warning-soft px-3 py-2 text-sm text-warning-strong"
              >
                {preview.target.capacityNote} The import is still allowed.
              </p>
            ) : null}

            {preview.ignoredHeaders.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                Columns not imported: {preview.ignoredHeaders.join(", ")}.
              </p>
            ) : null}

            {blocked ? (
              <IssueList
                tone="danger"
                title="Fix these rows, then check the file again. Nothing is imported until every row is valid."
                issues={preview.errors}
                total={preview.errorCount}
              />
            ) : null}

            {preview.warningCount > 0 ? (
              <IssueList
                tone="warning"
                title="These rows will import, but deserve a look first."
                issues={preview.warnings}
                total={preview.warningCount}
              />
            ) : null}

            {!blocked && preview.sample.length > 0 ? (
              <div className="overflow-hidden rounded-lg ring-1 ring-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-14">Row</TableHead>
                      <TableHead>Name</TableHead>
                      <TableHead>Gender</TableHead>
                      <TableHead>Date of birth</TableHead>
                      <TableHead className="hidden sm:table-cell">
                        Parent 1 phone
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.sample.map((row) => (
                      <TableRow key={row.row}>
                        <TableCell className="tabular-nums text-muted-foreground">
                          {row.row}
                        </TableCell>
                        <TableCell className="font-medium">
                          {row.name}
                          {row.registeredAs ? (
                            <span className="block text-xs font-normal text-muted-foreground">
                              Registered as {row.registeredAs}
                            </span>
                          ) : null}
                          {/* Phones have no room for the column; the number moves here (IM-03). */}
                          <span className="block text-xs font-normal text-muted-foreground sm:hidden">
                            Parent 1 phone: {row.parent1Phone ?? "—"}
                          </span>
                        </TableCell>
                        <TableCell>{row.gender}</TableCell>
                        <TableCell>{row.dateOfBirth}</TableCell>
                        <TableCell className="hidden sm:table-cell">
                          {row.parent1Phone ?? (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {preview.valid > preview.sample.length ? (
                  <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
                    and {preview.valid - preview.sample.length} more.
                  </p>
                ) : null}
              </div>
            ) : null}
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
          <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
            Cancel
          </DialogClose>
          <Button
            type="button"
            onClick={onImport}
            disabled={!preview || blocked || preview.valid === 0 || (pending && !preview)}
            pending={pending && Boolean(preview)}
            pendingLabel="Importing…"
          >
            <Upload />
            {preview && !blocked
              ? `Import ${preview.valid} ${preview.valid === 1 ? "student" : "students"}`
              : "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function IssueList({
  tone,
  title,
  issues,
  total,
}: {
  tone: "danger" | "warning";
  title: string;
  issues: ImportRowIssue[];
  total: number;
}) {
  const styles =
    tone === "danger"
      ? "border-danger/25 bg-danger-soft text-danger-strong"
      : "border-warning/25 bg-warning-soft text-warning-strong";

  return (
    <div className={`space-y-2 rounded-lg border px-3 py-2 text-sm ${styles}`}>
      <p className="font-medium">{title}</p>
      <ul className="max-h-48 space-y-1 overflow-y-auto">
        {issues.map((issue) => (
          <li key={issue.row}>
            <span className="font-medium tabular-nums">Row {issue.row}:</span>{" "}
            {issue.messages.join(" ")}
          </li>
        ))}
      </ul>
      {total > issues.length ? (
        <p className="text-xs">…and {total - issues.length} more.</p>
      ) : null}
    </div>
  );
}
