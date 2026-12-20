"use client";

import { AlertTriangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { saveReportNotesAction } from "@/app/schools/[schoolId]/(workspace)/studies/classes/report-notes-actions";
import { SaveBar, type SaveState } from "@/components/shared/save-bar";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { formatNumber } from "@/lib/format";
import { cleanNote, deliberationWarning, NOTE_MAX_LENGTH } from "@/lib/report-cards";
import { toast } from "@/lib/toast";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import type { Wording } from "@/lib/wording";
import { cn } from "@/lib/utils";

type Field = "classTeacherRemark" | "headTeacherComment" | "decision";

export type NotesRow = {
  student: { id: string; name: string; studentNumber: string };
  /** "80.2%", or null until the student's results are complete. */
  percentage: number | null;
  position: number | null;
  /** Saved values; null is a ruled line on the card. */
  classTeacherRemark: string | null;
  headTeacherComment: string | null;
  /** The year's decision, or for a TVET level its deliberation. */
  decision: string | null;
  /** A TVET level's year: modules Not Yet Competent. Null for General Education. */
  notYetCompetent: number | null;
  /**
   * A TVET report's School Manager comment from the results, printed when the
   * comment is left blank (`suggestedManagerComment`). Null elsewhere.
   */
  suggestedComment: string | null;
};

/** A decision the year may take: Promoted / Not promoted, or RTB's deliberations. */
export type DecisionOption = { value: string; label: string };

const keyOf = (studentId: string, field: Field) => `${studentId}:${field}`;

type SaveDecision = Parameters<typeof saveReportNotesAction>[1]["rows"][number]["decision"];

/**
 * What a class's report cards say in words, for one term or the year (report
 * cards stage 2, 2026-11-04): a row per student with their result for context,
 * then the class teacher's remark and the head teacher's comment (a term), or
 * the decision and the head teacher's comment (the year).
 *
 * Fields the user may not write are shown as text. As in the mark grid, only
 * edited fields are kept in state, one Save sends them all, the bar at the
 * bottom always says whether they are saved, a failed save keeps what was
 * typed, and leaving with unsaved changes asks first (marks-entry.md, via
 * report-card-print.md). Whatever is left blank stays a ruled line on the card,
 * to write by hand.
 */
export function ReportNotesGrid({
  schoolId,
  classId,
  period,
  rows,
  canClassTeacher,
  canHeadTeacher,
  classSize,
  wording,
  decisionOptions,
}: {
  schoolId: string;
  classId: string;
  /** A term id, or "annual". */
  period: string;
  rows: NotesRow[];
  canClassTeacher: boolean;
  canHeadTeacher: boolean;
  classSize: number;
  wording: Wording;
  decisionOptions: DecisionOption[];
}) {
  const labelOf = (value: string) => decisionOptions.find((option) => option.value === value)?.label ?? value;
  const router = useRouter();
  const annual = period === "annual";
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [pending, startTransition] = useTransition();

  const savedOf = (row: NotesRow, field: Field) => row[field] ?? "";
  const valueOf = (row: NotesRow, field: Field) => {
    const key = keyOf(row.student.id, field);
    return key in edits ? edits[key] : savedOf(row, field);
  };

  // A change is a value that differs from the saved one once cleaned up.
  const changedKeys = rows.flatMap((row) =>
    (["classTeacherRemark", "headTeacherComment", "decision"] as const)
      .map((field) => keyOf(row.student.id, field))
      .filter((key) => {
        if (!(key in edits)) return false;
        const [, field] = key.split(":") as [string, Field];
        const saved = savedOf(row, field);
        return field === "decision" ? edits[key] !== saved : (cleanNote(edits[key]) ?? "") !== saved;
      }),
  );

  const tooLong = (key: string) => {
    if (!(key in edits) || key.endsWith(":decision")) return null;
    const length = (cleanNote(edits[key]) ?? "").length;
    return length > NOTE_MAX_LENGTH ? `At most ${NOTE_MAX_LENGTH} characters (${length} now).` : null;
  };
  const errorOf = (key: string) => tooLong(key) ?? (key in edits ? (serverErrors[key] ?? null) : null);
  const invalidCount = changedKeys.filter((key) => errorOf(key) !== null).length;

  useUnsavedGuard(changedKeys.length > 0);
  const changedSet = new Set(changedKeys);

  function onSave() {
    const byStudent = new Map<string, Partial<Record<Field, string>>>();
    for (const key of changedKeys) {
      const [studentId, field] = key.split(":") as [string, Field];
      const row = byStudent.get(studentId) ?? {};
      row[field] = edits[key];
      byStudent.set(studentId, row);
    }

    setFailure(null);

    startTransition(async () => {
      let result: Awaited<ReturnType<typeof saveReportNotesAction>>;
      try {
        result = await saveReportNotesAction(schoolId, {
          classId,
          period,
          rows: [...byStudent].map(([studentId, fields]) => ({
            studentId,
            ...fields,
            decision: fields.decision as SaveDecision,
          })),
        });
      } catch {
        // A dropped connection: keep everything typed and say so.
        const message = "Not saved. What you typed is still on screen. Check your connection and try again.";
        setFailure(message);
        toast.error(message);
        return;
      }

      if (!result.ok) {
        setServerErrors(result.cellErrors ?? {});
        setFailure(`Not saved. ${result.error}`);
        toast.error(result.error);
        return;
      }

      toast.success(`Saved for ${formatNumber(result.saved)} ${result.saved === 1 ? "student" : "students"}.`);
      setServerErrors({});
      setSavedAt(new Date());
      startTransition(() => {
        router.refresh();
        setEdits({});
      });
    });
  }

  const setValue = (key: string, value: string) => setEdits((current) => ({ ...current, [key]: value }));

  /**
   * A remark or comment: a box for those who may write it, text for the rest.
   * A render function, not a component, so a box keeps its focus as you type.
   */
  function noteCell(row: NotesRow, field: Field, editable: boolean, label: string, suggestion: string | null = null) {
    const key = keyOf(row.student.id, field);
    const value = valueOf(row, field);
    const error = errorOf(key);
    const length = (cleanNote(value) ?? "").length;
    const dirty = changedSet.has(key);
    const counterId = `${key}-count`;

    if (!editable) {
      if (value) return <p className="text-sm whitespace-normal">{value}</p>;
      return suggestion ? (
        <p className="text-sm whitespace-normal text-muted-foreground">From the results: {suggestion}</p>
      ) : (
        <span className="text-sm text-muted-foreground">Written by hand</span>
      );
    }

    return (
      <div className="relative space-y-1">
        <Textarea
          aria-label={`${label}, ${row.student.name}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={counterId}
          value={value}
          onChange={(event) => setValue(key, event.target.value)}
          placeholder={suggestion ? `Blank: the report prints "${suggestion}"` : "Blank: written by hand"}
          rows={2}
          // 16 px on phones, so focusing does not zoom (audit SD-46).
          className={cn(
            "min-h-14 min-w-56 scroll-mb-28 scroll-ml-[45vw] text-base md:scroll-ml-56 md:text-sm",
            dirty && "border-warning bg-warning-soft",
          )}
        />
        {dirty ? (
          <span aria-hidden className="pointer-events-none absolute top-1.5 right-2 size-1.5 rounded-full bg-warning-strong" />
        ) : null}
        {/* The limit is known before it is hit (audit SD-47). */}
        <p
          id={counterId}
          className={cn(
            "text-right text-xs font-medium tabular-nums",
            length > NOTE_MAX_LENGTH ? "text-danger-strong" : "text-muted-foreground",
          )}
        >
          {formatNumber(length)} / {formatNumber(NOTE_MAX_LENGTH)}
        </p>
        {error ? <p className="text-sm text-danger-strong">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Scrolls in its own box, with the headings and the student's name held in
          view, so a comment typed far to the right still shows whose it is
          (audit SD-44). */}
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-border">
        <Table
          aria-label={annual ? "Year remarks and decisions" : "Term remarks and comments"}
          containerClassName="max-h-[calc(100dvh-13rem)] overflow-auto overscroll-contain print:max-h-none"
          className="border-separate border-spacing-0"
        >
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="sticky top-0 left-0 z-30 w-[40vw] min-w-28 max-w-56 border-b border-r border-border bg-card shadow-[1px_0_0_var(--border)] md:w-auto md:min-w-44">
                Student
              </TableHead>
              <TableHead className="sticky top-0 z-20 border-b border-border bg-card text-right">
                {annual ? "Year" : "Term"}
              </TableHead>
              {annual ? (
                <TableHead className="sticky top-0 z-20 min-w-44 border-b border-border bg-card">Decision</TableHead>
              ) : (
                <TableHead className="sticky top-0 z-20 min-w-64 border-b border-border bg-card">
                  {wording.ClassTeacher}&apos;s remark
                </TableHead>
              )}
              <TableHead className="sticky top-0 z-20 min-w-64 border-b border-border bg-card">
                {wording.HeadTeacher}&apos;s comment
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => {
              const decisionKey = keyOf(row.student.id, "decision");
              const decision = valueOf(row, "decision");
              const nyc = row.notYetCompetent ?? 0;
              // A promotion while modules are Not Yet Competent: warned, never refused.
              const warning =
                row.notYetCompetent === null ? null : deliberationWarning(decision || null, nyc, wording.subject);
              const nycNote =
                nyc > 0 ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatNumber(nyc)} {nyc === 1 ? wording.subject : wording.subjects} Not Yet Competent
                  </p>
                ) : null;
              const warningNote = warning ? (
                <p role="status" className="mt-1 flex items-start gap-1 text-sm font-medium text-warning-strong">
                  <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
                  {warning}
                </p>
              ) : null;

              return (
                <TableRow key={row.student.id} className="align-top hover:bg-transparent">
                  <TableCell className="sticky left-0 z-10 w-[40vw] min-w-28 max-w-56 border-b border-r border-border bg-card whitespace-normal shadow-[1px_0_0_var(--border)] md:w-auto md:min-w-44">
                    <span className="block leading-snug font-medium break-words">
                      <span className="mr-1 text-xs font-normal text-muted-foreground tabular-nums">{index + 1}.</span>
                      {row.student.name}
                    </span>
                    <span className="hidden font-mono text-xs text-muted-foreground md:block">
                      {row.student.studentNumber}
                    </span>
                  </TableCell>
                  <TableCell className="border-b border-border text-right whitespace-nowrap tabular-nums">
                    {row.percentage === null ? (
                      <span className="text-muted-foreground" title="Not every mark is in yet">
                        —
                      </span>
                    ) : (
                      <>
                        <span className="block font-semibold">{formatNumber(row.percentage)}%</span>
                        <span className="block text-xs text-muted-foreground">
                          {row.position === null ? "" : `${formatNumber(row.position)} / ${formatNumber(classSize)}`}
                        </span>
                      </>
                    )}
                  </TableCell>
                  {annual ? (
                    <TableCell className="border-b border-border">
                      {canHeadTeacher ? (
                        <NativeSelect
                          aria-label={`Decision, ${row.student.name}`}
                          value={decision}
                          onChange={(event) => setValue(decisionKey, event.target.value)}
                          className={cn("min-w-40", changedSet.has(decisionKey) && "border-warning bg-warning-soft")}
                        >
                          <option value="">Written by hand</option>
                          {decisionOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </NativeSelect>
                      ) : decision ? (
                        <span className="text-sm font-medium">{labelOf(decision)}</span>
                      ) : (
                        <span className="text-sm text-muted-foreground">Written by hand</span>
                      )}
                      {nycNote}
                      {warningNote}
                    </TableCell>
                  ) : (
                    <TableCell className="border-b border-border">
                      {noteCell(row, "classTeacherRemark", canClassTeacher, `${wording.ClassTeacher}'s remark`)}
                    </TableCell>
                  )}
                  <TableCell className="border-b border-border">
                    {noteCell(row, "headTeacherComment", canHeadTeacher, `${wording.HeadTeacher}'s comment`, row.suggestedComment)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {canClassTeacher || canHeadTeacher ? (
        <SaveBar
          state={(pending ? "saving" : failure ? "failed" : savedAt ? "saved" : "idle") satisfies SaveState}
          failureMessage={failure ?? undefined}
          savedAt={savedAt}
          changeCount={changedKeys.length}
          invalidCount={invalidCount}
          noun={["change", "changes"]}
          saveLabel="Save"
          onSave={onSave}
          onDiscard={() => {
            setEdits({});
            setServerErrors({});
            setFailure(null);
          }}
        />
      ) : null}
    </div>
  );
}
