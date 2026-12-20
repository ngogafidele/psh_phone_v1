"use client";

import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { memo, useCallback, useState, useTransition } from "react";

import { saveMarksAction } from "@/app/schools/[schoolId]/(workspace)/studies/classes/actions";
import { Callout } from "@/components/shared/callout";
import { SaveBar, type SaveState } from "@/components/shared/save-bar";
import { AssessmentDialog } from "@/components/studies/marks/assessment-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/format";
import {
  TVET_KINDS,
  TVET_KIND_LABEL,
  parseScore,
  sheetShares,
  subjectResult,
  type AssessmentKindName,
  type SheetWeights,
  type SubjectResult,
  type TvetKindName,
} from "@/lib/marks";
import { toast } from "@/lib/toast";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import { cn } from "@/lib/utils";

export type GridTest = {
  id: string;
  kind: AssessmentKindName;
  title: string;
  maxScore: number;
  markCount: number;
};

export type GridStudent = { id: string; name: string; studentNumber: string };

/** studentId -> testId -> value. One object per row, so an edit re-renders one row. */
type ByRow<T> = Record<string, Record<string, T>>;

const keyOf = (testId: string, studentId: string) => `${testId}:${studentId}`;
const cellId = (row: number, column: number) => `mark-${row}-${column}`;
const errorId = (row: number, column: number) => `mark-error-${row}-${column}`;
const SAVE_BUTTON_ID = "save-marks";

/** "At most 20" -> "above the maximum of 20.", for the list under the grid. */
function describeError(error: string | null, maxScore: number) {
  if (!error) return "";
  if (error.startsWith("At most")) return `above the maximum of ${formatNumber(maxScore)}.`;
  if (error === "A whole number") return "marks are whole numbers.";
  return error.charAt(0).toLowerCase() + error.slice(1);
}

/** A worked-out column after the tests: CAT and exam parts, or a TVET sheet's kinds. */
type PartColumn = { key: "cat" | "exam" | TvetKindName; label: string; max: number };

function partValue(result: SubjectResult, key: PartColumn["key"]) {
  if (key === "cat") return result.cat;
  if (key === "exam") return result.exam;
  return result.tvet?.[key] ?? null;
}

/** A derived part ("CAT /50"): the value, or a muted dash until it can be worked out. */
function Part({ value }: { value: number | null }) {
  return value === null ? (
    <span className="text-muted-foreground">—</span>
  ) : (
    <span className="tabular-nums">{formatNumber(value)}</span>
  );
}

/**
 * One subject's marks for a class and term: a row per student, a column per
 * test, then the CAT part, exam part and total, worked out as you type with
 * the same arithmetic the results page uses (`lib/marks.ts`).
 *
 * Built for copying marks from a paper list on a phone (design-system/pages/
 * marks-entry.md): the student's name and the test headings stay in view while
 * the grid scrolls; Enter goes down the column, arrows move about; a tapped
 * cell is selected so typing replaces it; the bar at the bottom always says
 * whether the marks are saved; and nothing typed is lost to a failed save or a
 * link clicked by mistake.
 *
 * Only edited cells are kept in state; everything else reads from the saved
 * marks passed in, so a save followed by a refresh lands on the server's values
 * with nothing to re-sync. The checks here mirror `parseScore`; the server
 * applies the same rule again and stays the authority.
 */
export function MarkGrid({
  schoolId,
  sheetId,
  weights,
  tests,
  students,
  scores,
  canEdit,
}: {
  schoolId: string;
  sheetId: string;
  weights: SheetWeights;
  tests: GridTest[];
  students: GridStudent[];
  /** Saved marks, "testId:studentId" -> score. */
  scores: Record<string, number>;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [edits, setEdits] = useState<ByRow<string>>({});
  // A cell's error shows once the person has left it (or the server named it),
  // not on every keystroke.
  const [revealed, setRevealed] = useState<ByRow<true>>({});
  const [serverErrors, setServerErrors] = useState<ByRow<string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [pending, startTransition] = useTransition();

  const shares = sheetShares(weights);
  const tvet = weights.scheme === "TVET";
  // A TVET sheet: each kind it has, out of the weight, then the term mark
  // (2026-12-09). Otherwise the CAT and exam parts, as before.
  const parts: PartColumn[] = tvet
    ? TVET_KINDS.filter((kind) => tests.some((test) => test.kind === kind)).map((kind) => ({
        key: kind,
        label: TVET_KIND_LABEL[kind],
        max: weights.maxMarks,
      }))
    : [
        ...(shares.cat > 0 ? [{ key: "cat" as const, label: "CAT", max: shares.cat }] : []),
        ...(shares.exam > 0 ? [{ key: "exam" as const, label: "Exam", max: shares.exam }] : []),
      ];
  const maxById = new Map(tests.map((test) => [test.id, test.maxScore]));
  const testIndex = new Map(tests.map((test, index) => [test.id, index]));
  const rowOf = new Map(students.map((student, index) => [student.id, index]));

  // Changed cells, in grid order. Edits for a test that has since been deleted
  // are ignored rather than sent (audit SD-28).
  const changed: { studentId: string; testId: string; value: string; error: string | null }[] = [];
  for (const student of students) {
    const rowEdits = edits[student.id];
    if (!rowEdits) continue;
    for (const test of tests) {
      if (!(test.id in rowEdits)) continue;
      const key = keyOf(test.id, student.id);
      const saved = key in scores ? String(scores[key]) : "";
      const value = rowEdits[test.id];
      if (value.trim() === saved) continue;
      const parsed = parseScore(value, test.maxScore);
      const error = serverErrors[student.id]?.[test.id] ?? (parsed.ok ? null : parsed.error);
      changed.push({ studentId: student.id, testId: test.id, value, error });
    }
  }
  const invalid = changed.filter((cell) => cell.error !== null);

  useUnsavedGuard(changed.length > 0);

  // Stable handlers, so a keystroke re-renders only its own row.
  const rows = students.length;
  const columns = tests.length;

  const focusCell = useCallback((row: number, column: number) => {
    if (row >= rows) {
      document.getElementById(SAVE_BUTTON_ID)?.focus();
      return;
    }
    if (row < 0 || column < 0 || column >= columns) return;
    const next = document.getElementById(cellId(row, column));
    if (next instanceof HTMLInputElement) {
      next.focus({ preventScroll: true });
      next.select();
      // Into view, clear of the sticky headings and the save bar (scroll-margin).
      next.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [rows, columns]);

  const onChangeCell = useCallback((studentId: string, testId: string, value: string) => {
    setEdits((current) => ({ ...current, [studentId]: { ...current[studentId], [testId]: value } }));
    setServerErrors((current) => {
      if (!current[studentId]?.[testId]) return current;
      const row = { ...current[studentId] };
      delete row[testId];
      return { ...current, [studentId]: row };
    });
  }, []);

  const onBlurCell = useCallback((studentId: string, testId: string) => {
    setRevealed((current) =>
      current[studentId]?.[testId] ? current : { ...current, [studentId]: { ...current[studentId], [testId]: true } },
    );
  }, []);

  const onKeyDownCell = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>, row: number, column: number) => {
      const input = event.currentTarget;
      const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
      const atEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;

      if (event.key === "Enter") {
        event.preventDefault();
        focusCell(row + (event.shiftKey ? -1 : 1), column);
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        focusCell(row + 1 < rows ? row + 1 : row, column);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        focusCell(row - 1, column);
      } else if (event.key === "ArrowLeft" && atStart) {
        event.preventDefault();
        focusCell(row, column - 1);
      } else if (event.key === "ArrowRight" && atEnd) {
        event.preventDefault();
        focusCell(row, column + 1);
      }
    },
    [focusCell, rows],
  );

  function onSave() {
    const entries = changed.map(({ testId, studentId, value }) => ({
      assessmentId: testId,
      studentId,
      score: value.trim(),
    }));
    setFailure(null);

    startTransition(async () => {
      let result: Awaited<ReturnType<typeof saveMarksAction>>;
      try {
        result = await saveMarksAction(schoolId, { sheetId, entries });
      } catch {
        // A dropped connection: keep every typed mark and say so (audit SD-16).
        const message = "Marks not saved. They are still on screen. Check your connection and try again.";
        setFailure(message);
        toast.error(message);
        return;
      }

      if (!result.ok) {
        const nested: ByRow<string> = {};
        const shown: ByRow<true> = {};
        for (const [key, message] of Object.entries(result.cellErrors ?? {})) {
          const [testId, studentId] = key.split(":");
          nested[studentId] = { ...nested[studentId], [testId]: message };
          shown[studentId] = { ...shown[studentId], [testId]: true };
        }
        setServerErrors(nested);
        setRevealed((current) => ({ ...current, ...shown }));
        setFailure(`Not saved. ${result.error}`);
        toast.error(result.error);
        return;
      }

      toast.success(`${formatNumber(result.saved)} ${result.saved === 1 ? "mark" : "marks"} saved.`);
      setServerErrors({});
      setSavedAt(new Date());
      // Cleared in the same transition as the refresh, so the saved values
      // replace the edits without a flash of the old ones.
      startTransition(() => {
        router.refresh();
        setEdits({});
        setRevealed({});
      });
    });
  }

  function onDiscard() {
    setEdits({});
    setRevealed({});
    setServerErrors({});
    setFailure(null);
  }

  const shownErrors = invalid.filter(({ studentId, testId }) => revealed[studentId]?.[testId]);
  const state: SaveState = pending ? "saving" : failure ? "failed" : savedAt ? "saved" : "idle";
  const studentName = new Map(students.map((student) => [student.id, student.name]));
  const testTitle = new Map(tests.map((test) => [test.id, test.title]));

  return (
    <div className="space-y-3">
      {/* The grid scrolls inside its own box, so the headings (top) and the
          names (left) can stay put. Taller screens get a taller box. */}
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-border">
        <Table
          aria-label="Marks"
          containerClassName="max-h-[calc(100dvh-13rem)] overflow-auto overscroll-contain print:max-h-none"
          className="border-separate border-spacing-0"
        >
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="sticky top-0 left-0 z-30 w-[42vw] min-w-28 max-w-60 border-b border-r border-border bg-card shadow-[1px_0_0_var(--border)] md:w-auto md:min-w-52">
                Student
              </TableHead>
              {tests.map((test) => (
                <TableHead
                  key={test.id}
                  className="sticky top-0 z-20 min-w-[4.75rem] border-b border-border bg-card px-1.5 text-center align-bottom whitespace-normal"
                >
                  <span className="inline-flex items-center gap-0.5">
                    <span className={test.kind === "EXAM" || test.kind === "COMPREHENSIVE" ? "font-semibold" : undefined}>
                      {test.title}
                    </span>
                    {canEdit ? (
                      <AssessmentDialog
                        schoolId={schoolId}
                        kind={test.kind}
                        existing={test}
                        trigger={
                          <Button variant="ghost" size="icon-xs" aria-label={`Edit ${test.title}`}>
                            <Pencil />
                          </Button>
                        }
                      />
                    ) : null}
                  </span>
                  <span className="block text-xs font-medium text-muted-foreground">
                    / {formatNumber(test.maxScore)}
                  </span>
                </TableHead>
              ))}
              {parts.map((part) => (
                <TableHead
                  key={part.key}
                  className="sticky top-0 z-20 border-b border-border bg-muted text-right align-bottom"
                >
                  {part.label}
                  <span className="block text-xs font-medium text-muted-foreground">/ {formatNumber(part.max)}</span>
                </TableHead>
              ))}
              <TableHead className="sticky top-0 z-20 border-b border-border bg-muted text-right align-bottom">
                {tvet ? "Mark" : "Total"}
                <span className="block text-xs font-medium text-muted-foreground">
                  / {formatNumber(weights.maxMarks)}
                </span>
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {students.map((student, row) => (
              <GridRow
                key={student.id}
                student={student}
                row={row}
                tests={tests}
                scores={scores}
                weights={weights}
                parts={parts}
                canEdit={canEdit}
                rowEdits={edits[student.id]}
                rowRevealed={revealed[student.id]}
                rowServerErrors={serverErrors[student.id]}
                onChangeCell={onChangeCell}
                onBlurCell={onBlurCell}
                onKeyDownCell={onKeyDownCell}
              />
            ))}
          </TableBody>
        </Table>
      </div>

      {tests.length > 1 ? (
        <p className="text-xs font-medium text-muted-foreground md:hidden" data-print="hide">
          Scroll the grid sideways for more tests and the totals →
        </p>
      ) : null}

      {shownErrors.length > 0 ? (
        <Callout tone="danger" role="alert" title="Correct these marks before saving">
          <ul className="space-y-0.5">
            {shownErrors.map(({ studentId, testId, error }) => {
              const row = rowOf.get(studentId) ?? 0;
              const column = testIndex.get(testId) ?? 0;
              return (
                <li key={`${studentId}:${testId}`} id={errorId(row, column)}>
                  <button
                    type="button"
                    className="cursor-pointer text-left underline underline-offset-2"
                    onClick={() => focusCell(row, column)}
                  >
                    {studentName.get(studentId)}, {testTitle.get(testId)}
                  </button>
                  : {describeError(error, maxById.get(testId) ?? 0)}
                </li>
              );
            })}
          </ul>
        </Callout>
      ) : null}

      {canEdit ? (
        <SaveBar
          state={state}
          failureMessage={failure ?? undefined}
          savedAt={savedAt}
          changeCount={changed.length}
          invalidCount={invalid.length}
          noun={["mark", "marks"]}
          saveLabel="Save marks"
          saveButtonId={SAVE_BUTTON_ID}
          onSave={onSave}
          onDiscard={onDiscard}
        />
      ) : null}
    </div>
  );
}

/**
 * One student's row. Memoised: it re-renders only when its own edits, errors
 * or the saved marks change, so typing stays quick on a 60-student sheet on a
 * low-end phone (audit SD-29).
 */
const GridRow = memo(function GridRow({
  student,
  row,
  tests,
  scores,
  weights,
  parts,
  canEdit,
  rowEdits,
  rowRevealed,
  rowServerErrors,
  onChangeCell,
  onBlurCell,
  onKeyDownCell,
}: {
  student: GridStudent;
  row: number;
  tests: GridTest[];
  scores: Record<string, number>;
  weights: SheetWeights;
  parts: PartColumn[];
  canEdit: boolean;
  rowEdits: Record<string, string> | undefined;
  rowRevealed: Record<string, true> | undefined;
  rowServerErrors: Record<string, string> | undefined;
  onChangeCell: (studentId: string, testId: string, value: string) => void;
  onBlurCell: (studentId: string, testId: string) => void;
  onKeyDownCell: (event: React.KeyboardEvent<HTMLInputElement>, row: number, column: number) => void;
}) {
  const saved = (testId: string) => {
    const key = keyOf(testId, student.id);
    return key in scores ? String(scores[key]) : "";
  };
  const valueOf = (testId: string) => (rowEdits && testId in rowEdits ? rowEdits[testId] : saved(testId));

  const typed = new Map<string, number>();
  for (const test of tests) {
    const parsed = parseScore(valueOf(test.id), test.maxScore);
    if (parsed.ok && parsed.score !== null) typed.set(test.id, parsed.score);
  }
  const result = subjectResult(weights, tests, typed);

  return (
    <TableRow className="hover:bg-transparent">
      <TableCell className="sticky left-0 z-10 w-[42vw] min-w-28 max-w-60 border-b border-r border-border bg-card align-middle whitespace-normal shadow-[1px_0_0_var(--border)] md:w-auto md:min-w-52">
        <span className="block leading-snug font-medium break-words">
          <span className="mr-1 text-xs font-normal text-muted-foreground tabular-nums">{row + 1}.</span>
          {student.name}
        </span>
        <span className="hidden font-mono text-xs text-muted-foreground md:block">{student.studentNumber}</span>
      </TableCell>

      {tests.map((test, column) => {
        const value = valueOf(test.id);
        const dirty = rowEdits !== undefined && test.id in rowEdits && value.trim() !== saved(test.id);
        const parsed = parseScore(value, test.maxScore);
        const error = rowServerErrors?.[test.id] ?? (parsed.ok ? null : parsed.error);
        const showError = error !== null && (rowRevealed?.[test.id] ?? false);

        return (
          <TableCell key={test.id} className="border-b border-border px-1.5 text-center">
            {canEdit ? (
              // The dot is placed on the box itself, not the (wider) cell.
              <span className="relative inline-block">
                <Input
                  id={cellId(row, column)}
                  inputMode="numeric"
                  enterKeyHint="next"
                  autoComplete="off"
                  placeholder="–"
                  aria-label={`${student.name}, ${test.title}, out of ${test.maxScore}`}
                  aria-invalid={showError || undefined}
                  aria-describedby={showError ? errorId(row, column) : undefined}
                  value={value}
                  onChange={(event) => onChangeCell(student.id, test.id, event.target.value)}
                  onFocus={(event) => {
                    // Selected, so typing replaces the mark rather than adding to it.
                    const input = event.currentTarget;
                    requestAnimationFrame(() => input.select());
                  }}
                  onBlur={() => {
                    if (dirty) onBlurCell(student.id, test.id);
                  }}
                  onKeyDown={(event) => onKeyDownCell(event, row, column)}
                  className={cn(
                    "mx-auto h-9 w-16 scroll-mt-20 scroll-mb-28 scroll-ml-[45vw] px-2 text-right text-base tabular-nums pointer-coarse:h-10 md:scroll-ml-60 md:text-base",
                    dirty && "border-warning bg-warning-soft",
                    showError && "border-danger-strong bg-danger-soft",
                  )}
                />
                {dirty && !showError ? (
                  // Unsaved, told by a dot as well as the colour.
                  <span
                    aria-hidden
                    className="pointer-events-none absolute -top-1 -right-1 size-2 rounded-full bg-warning-strong ring-2 ring-card"
                  />
                ) : null}
              </span>
            ) : (
              <span className="tabular-nums">
                {value ? formatNumber(Number(value)) : <span className="text-muted-foreground">—</span>}
              </span>
            )}
          </TableCell>
        );
      })}

      {parts.map((part) => (
        <TableCell key={part.key} className="border-b border-border bg-muted/60 text-right">
          <Part value={partValue(result, part.key)} />
        </TableCell>
      ))}
      <TableCell className="border-b border-border bg-muted/60 text-right font-semibold">
        <Part value={result.total} />
      </TableCell>
    </TableRow>
  );
});
