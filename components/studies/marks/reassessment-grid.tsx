"use client";

import { Loader2, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { saveReassessmentsAction } from "@/app/schools/[schoolId]/(workspace)/studies/tvet-actions";
import { Callout } from "@/components/shared/callout";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber } from "@/lib/format";
import { moduleDecision, parsePercent, shownAnnualPercent } from "@/lib/marks";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import { cn } from "@/lib/utils";

export type ReassessmentRow = {
  student: { id: string; name: string; studentNumber: string };
  /** The annual average so far; null before any complete term. */
  average: number | null;
  /** Unrounded; null with no average. */
  percent: number | null;
  provisional: boolean;
  mayReassess: boolean;
  reassessment: number | null;
};

/**
 * A TVET module's year in one level (2026-12-09): each learner's annual
 * average and %, and the decision against the pass line. Below the line, a
 * re-assessment (a whole %) may be entered by whoever marks the module; it
 * then decides C or NYC. The decision shown updates as you type.
 */
export function ReassessmentGrid({
  schoolId,
  classId,
  subjectId,
  weight,
  passLine,
  rows,
  canEdit,
}: {
  schoolId: string;
  classId: string;
  subjectId: string;
  weight: number;
  passLine: number;
  rows: ReassessmentRow[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [cellErrors, setCellErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const saved = (row: ReassessmentRow) => (row.reassessment === null ? "" : String(row.reassessment));
  const valueOf = (row: ReassessmentRow) => (row.student.id in edits ? edits[row.student.id] : saved(row));
  const changed = rows.filter((row) => row.student.id in edits && edits[row.student.id].trim() !== saved(row));
  const invalid = changed.filter((row) => !parsePercent(valueOf(row)).ok);

  useUnsavedGuard(changed.length > 0);

  function save() {
    setFailure(null);
    setCellErrors({});
    startTransition(async () => {
      const result = await saveReassessmentsAction(schoolId, {
        classId,
        subjectId,
        entries: changed.map((row) => ({ studentId: row.student.id, percent: valueOf(row) })),
      });
      if (!result.ok) {
        setFailure(result.error);
        setCellErrors(result.cellErrors ?? {});
        return;
      }
      setEdits({});
      toast.success(result.saved === 1 ? "Re-assessment saved." : `${formatNumber(result.saved ?? 0)} re-assessments saved.`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {failure ? (
        <Callout tone="danger" role="alert">
          {failure}
        </Callout>
      ) : null}

      <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Learner</TableHead>
              <TableHead className="text-right">
                Annual average
                <span className="block text-xs font-medium text-muted-foreground">/ {formatNumber(weight)}</span>
              </TableHead>
              <TableHead className="text-right">Annual %</TableHead>
              <TableHead className="text-center">Re-assessment %</TableHead>
              <TableHead className="text-right">Decision</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const value = valueOf(row);
              const parsed = parsePercent(value);
              const typed = parsed.ok ? parsed.percent : row.reassessment;
              const decision = moduleDecision(row.percent, row.mayReassess ? typed : null, passLine);
              const error = cellErrors[row.student.id] ?? (parsed.ok ? null : parsed.error);
              const dirty = row.student.id in edits && value.trim() !== saved(row);

              return (
                <TableRow key={row.student.id}>
                  <TableCell className="font-medium">
                    {row.student.name}
                    <span className="block font-mono text-xs font-normal text-muted-foreground">
                      {row.student.studentNumber}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.average === null ? <span className="text-muted-foreground">—</span> : formatNumber(row.average)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.percent === null ? <span className="text-muted-foreground">—</span> : `${shownAnnualPercent(row.percent).toFixed(1)}%`}
                  </TableCell>
                  <TableCell className="text-center">
                    {row.mayReassess && canEdit ? (
                      <span className="inline-flex flex-col items-center">
                        <Input
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="–"
                          aria-label={`${row.student.name}, re-assessment percentage`}
                          aria-invalid={Boolean(error) || undefined}
                          value={value}
                          onChange={(event) => setEdits((current) => ({ ...current, [row.student.id]: event.target.value }))}
                          className={cn(
                            "h-9 w-16 px-2 text-right tabular-nums",
                            dirty && "border-warning bg-warning-soft",
                            error && "border-danger-strong bg-danger-soft",
                          )}
                        />
                        {error ? <span className="mt-1 text-xs text-danger-strong">{error}</span> : null}
                      </span>
                    ) : row.mayReassess && row.reassessment !== null ? (
                      <span className="tabular-nums">{row.reassessment}%</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {decision === null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        <StatusBadge tone={decision === "C" ? "success" : "danger"}>
                          {decision === "C" ? "C" : "NYC"}
                        </StatusBadge>
                        {row.provisional ? <span className="text-xs text-muted-foreground">so far</span> : null}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {canEdit && rows.some((row) => row.mayReassess) ? (
        <div className="flex items-center justify-end gap-3">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {changed.length === 0 ? "All saved." : `${formatNumber(changed.length)} unsaved.`}
          </p>
          <Button type="button" onClick={save} disabled={pending || changed.length === 0 || invalid.length > 0}>
            {pending ? <Loader2 className="animate-spin" /> : <Save />}
            Save re-assessments
          </Button>
        </div>
      ) : null}
    </div>
  );
}
