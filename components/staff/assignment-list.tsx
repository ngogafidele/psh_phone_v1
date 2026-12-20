"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";

import { endAssignmentAction } from "@/app/schools/[schoolId]/(workspace)/staff/actions";
import { Badge } from "@/components/ui/badge";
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
import { formatDate, staffAssignmentRoleLabel } from "@/lib/format";
import { StaffAssignmentRole } from "@/lib/generated/prisma/enums";
import type { Wording } from "@/lib/wording";

export type AssignmentView = {
  id: string;
  role: StaffAssignmentRole;
  isActive: boolean;
  assignedAt: Date;
  endedAt: Date | null;
  class: { id: string; name: string; level: string };
  subject: { id: string; name: string; code: string | null } | null;
};

/** "S2 A Mathematics", or "S2 A class teacher" for a post with no subject. */
function postName(assignment: AssignmentView, wording: Wording) {
  return assignment.subject
    ? `${assignment.class.name} ${assignment.subject.name}`
    : `${assignment.class.name} ${staffAssignmentRoleLabel(assignment.role, wording).toLowerCase()}`;
}

/**
 * Ends one post, after asking (SF-10): it changes who teaches a class, and the
 * button sits in a dense list where the wrong row is easy to hit.
 */
function EndAssignmentButton({
  schoolId,
  assignment,
  staffName,
  wording,
}: {
  schoolId: string;
  assignment: AssignmentView;
  staffName: string;
  wording: Wording;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const post = postName(assignment, wording);

  function onEnd() {
    const formData = new FormData();
    formData.set("assignmentId", assignment.id);

    startTransition(async () => {
      const result = await endAssignmentAction(schoolId, formData).catch(() => ({
        ok: false as const,
        error: "The post was not ended: the connection dropped. Try again.",
      }));

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(`${staffName}'s ${post} post ended.`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (pending ? undefined : setOpen(next))}>
      <DialogTrigger
        render={
          <Button
            variant="destructive"
            size="sm"
            aria-label={`End ${staffName}'s ${post} post`}
          />
        }
      >
        <X /> End
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            End {staffName}&apos;s {post} post?
          </DialogTitle>
          <DialogDescription>
            They stop teaching it from today. The post stays in their history,
            with the dates it started and ended.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose
            render={<Button type="button" variant="outline" disabled={pending} />}
          >
            Keep it
          </DialogClose>
          <Button
            type="button"
            variant="destructive-solid"
            onClick={onEnd}
            pending={pending}
            pendingLabel="Ending…"
          >
            <X /> End post
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Current and past posts for one staff member.
 *
 * Ending a post is a client-triggered Server Action rather than a link, because
 * it is a mutation — and the action re-checks the school and the caller's role
 * regardless of what this component sends.
 */
export function AssignmentList({
  schoolId,
  assignments,
  canManage,
  staffName,
  wording: w,
}: {
  schoolId: string;
  assignments: AssignmentView[];
  canManage: boolean;
  /** Named in the confirmation, so the right person's post is ended. */
  staffName: string;
  wording: Wording;
}) {
  if (assignments.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No {w.class} or {w.subject} posts for the current academic year.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border">
      {assignments.map((assignment) => (
        <li
          key={assignment.id}
          className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
        >
          <div className="min-w-0 space-y-1">
            <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
              <Link
                href={`/schools/${schoolId}/students/classes/${assignment.class.id}`}
                className="rounded outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {assignment.class.name}
              </Link>
              {assignment.subject ? (
                <span className="text-muted-foreground">
                  · {assignment.subject.name}
                </span>
              ) : null}
            </p>

            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant={
                  assignment.role === StaffAssignmentRole.CLASS_TEACHER
                    ? "secondary"
                    : "outline"
                }
              >
                {staffAssignmentRoleLabel(assignment.role, w)}
              </Badge>
              {assignment.isActive ? null : (
                <span className="text-sm text-muted-foreground">
                  Ended {assignment.endedAt ? formatDate(assignment.endedAt) : ""}
                </span>
              )}
            </div>
          </div>

          {assignment.isActive && canManage ? (
            <EndAssignmentButton
              schoolId={schoolId}
              assignment={assignment}
              staffName={staffName}
              wording={w}
            />
          ) : null}
        </li>
      ))}
    </ul>
  );
}
