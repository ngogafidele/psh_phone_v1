"use client";

import { History } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatDate, formatDateTime } from "@/lib/format";

export type RecordEdit = {
  id: string;
  editedAt: Date;
  editedBy: string;
  violationBefore: string;
  violationAfter: string;
  occurredAtBefore: Date;
  occurredAtAfter: Date;
  pointsBefore: number;
  pointsAfter: number;
  notesBefore: string | null;
  notesAfter: string | null;
};

/** Only the fields an edit changed, as "before → after". */
function changesOf(edit: RecordEdit) {
  const changes: { label: string; before: string; after: string }[] = [];

  if (edit.violationBefore !== edit.violationAfter) {
    changes.push({ label: "Violation", before: edit.violationBefore, after: edit.violationAfter });
  }
  if (edit.occurredAtBefore.getTime() !== edit.occurredAtAfter.getTime()) {
    changes.push({
      label: "Date",
      before: formatDate(edit.occurredAtBefore),
      after: formatDate(edit.occurredAtAfter),
    });
  }
  if (edit.pointsBefore !== edit.pointsAfter) {
    changes.push({ label: "Points", before: String(edit.pointsBefore), after: String(edit.pointsAfter) });
  }
  if (edit.notesBefore !== edit.notesAfter) {
    changes.push({ label: "Notes", before: edit.notesBefore ?? "—", after: edit.notesAfter ?? "—" });
  }

  return changes;
}

/**
 * What a discipline record first said and every edit since, oldest first
 * (2026-10-27). Shown to everyone who sees the record.
 */
export function RecordHistoryDialog({
  recordedBy,
  recordedAt,
  edits,
}: {
  recordedBy: string;
  recordedAt: Date;
  edits: RecordEdit[];
}) {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button variant="ghost" size="xs" className="text-muted-foreground">
            <History /> Edited
          </Button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit history</DialogTitle>
          <DialogDescription>
            Recorded by {recordedBy} on {formatDateTime(recordedAt)}, then edited{" "}
            {edits.length === 1 ? "once" : `${edits.length} times`}.
          </DialogDescription>
        </DialogHeader>

        <ol className="max-h-96 space-y-4 overflow-y-auto">
          {edits.map((edit) => (
            <li key={edit.id} className="space-y-1.5 border-l-2 border-border pl-3">
              <p className="text-sm font-medium">
                {formatDateTime(edit.editedAt)} · {edit.editedBy}
              </p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                {changesOf(edit).map((change) => (
                  <div key={change.label} className="contents">
                    <dt className="text-muted-foreground">{change.label}</dt>
                    <dd className="break-words">
                      <span className="text-muted-foreground line-through">{change.before}</span>{" "}
                      → {change.after}
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}
