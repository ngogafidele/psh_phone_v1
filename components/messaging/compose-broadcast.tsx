"use client";

import { Search, Send, TriangleAlert, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  memo,
  useCallback,
  useDeferredValue,
  useMemo,
  useState,
  useTransition,
} from "react";
import { toast } from "@/lib/toast";

import { MultiPartWarning } from "@/components/messaging/multi-part-warning";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { sendBroadcastAction } from "@/lib/actions/messaging";
import { getFeature } from "@/lib/features";
import { formatNumber } from "@/lib/format";
import { normaliseRwandanPhone } from "@/lib/messaging/provider";
import {
  BROADCAST_MAX_RECIPIENTS,
  planRecipients,
} from "@/lib/messaging/recipients";
import {
  BROADCAST_MAX_SEGMENTS,
  composeBroadcast,
  gsm7Length,
  smsSegments,
} from "@/lib/messaging/templates";
import type { MessagingCandidate } from "@/lib/queries/messaging";
import { useUnsavedGuard } from "@/lib/use-unsaved-guard";
import { cn } from "@/lib/utils";
import type { Wording } from "@/lib/wording";

/** Rows drawn at once. Selecting "all matching" still covers every match. */
const VISIBLE_ROWS = 300;

const NOT_ENROLLED = "__none__";

type Reach = "ok" | "none" | "invalid";

function reachOf(candidate: MessagingCandidate): Reach {
  if (!candidate.parent1Phone?.trim()) return "none";
  return normaliseRwandanPhone(candidate.parent1Phone) ? "ok" : "invalid";
}

/**
 * One student whose parent may be texted. The whole row is the tick target
 * (MS-16), and rows are memoised so one tick redraws one row, not 300 (MS-17).
 */
const RecipientRow = memo(function RecipientRow({
  candidate,
  state,
  checked,
  onToggle,
}: {
  candidate: MessagingCandidate;
  state: Reach | undefined;
  checked: boolean;
  onToggle: (id: string, checked: boolean) => void;
}) {
  const number =
    state === "ok" ? (
      <span className="font-mono text-xs">{candidate.parent1Phone}</span>
    ) : state === "invalid" ? (
      // The reason in words, not a tooltip (MS-14).
      <span className="text-xs text-danger-strong">
        Cannot dial {candidate.parent1Phone}: not a Rwandan mobile
      </span>
    ) : (
      <span className="text-xs text-muted-foreground">No number</span>
    );

  return (
    <li>
      <label
        className={cn(
          "grid min-h-11 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-0.5 px-3 py-2.5 text-sm transition-colors hover:bg-muted md:grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-center",
          checked && "bg-primary-soft hover:bg-primary-soft",
        )}
      >
        <Checkbox
          checked={checked}
          onCheckedChange={(value) => onToggle(candidate.id, value)}
          aria-label={`Message ${candidate.name}'s parent`}
          className="mt-0.5 md:mt-0"
        />
        {/* Three lines on a phone: name; ID · class; Parent 1 · number. */}
        <span className="min-w-0">
          <span className="block font-medium break-words">{candidate.name}</span>
          <span className="block text-xs text-muted-foreground">
            <span className="font-mono">{candidate.studentNumber}</span>
            <span className="md:hidden"> · {candidate.className ?? "Not enrolled"}</span>
          </span>
        </span>
        <span className="hidden text-muted-foreground md:block">
          {candidate.className ?? "Not enrolled"}
        </span>
        <span className="col-start-2 flex flex-wrap items-baseline gap-x-2 md:col-start-auto md:block">
          <span className="md:contents">
            <span className="text-muted-foreground md:hidden">Parent 1: </span>
            {candidate.parent1Name ?? <span className="text-muted-foreground">—</span>}
          </span>
          {/* On a phone the number follows on the same line, or wraps whole. */}
          <span className="whitespace-nowrap md:hidden">{number}</span>
        </span>
        <span className="hidden md:block">{number}</span>
      </label>
    </li>
  );
});

/**
 * Writing a message and choosing whose guardians receive it.
 *
 * The filters and the selection are local state, not URL state as on the
 * rosters: the selection is a working set built up across several filters —
 * tick Senior 1, switch to Senior 2, tick some more — and a filter change must
 * not throw it away.
 *
 * Everything shown here about who is reached is a preview computed with the
 * same rules the server runs (`planRecipients`, `composeBroadcast`). The
 * action re-derives all of it from the students it loads itself.
 *
 * messaging.md: recipients, then the message, then the cost, which on a phone
 * stays in a bar at the bottom with Send, so the balance after sending is
 * seen before anything goes (MS-10, MS-11).
 */
export function ComposeBroadcast({
  schoolId,
  schoolName,
  candidates,
  classes,
  walletBalance,
  contactPhone,
  wording,
}: {
  schoolId: string;
  schoolName: string;
  candidates: MessagingCandidate[];
  classes: { id: string; name: string }[];
  /** SMS left, as of page load. The server checks again under a lock. */
  walletBalance: number;
  /** Added as the last line (`getContactPhone`); the server looks it up again. */
  contactPhone: string | null;
  wording: Wording;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [sent, setSent] = useState(false);

  // The subject starts with the school's name: the sender ID is shared, so
  // without it a parent cannot tell which school is writing. Subject and body
  // are written apart (2026-12-17) and sent as one text, the subject as its
  // first line; the server receives and checks that text as before.
  const initialSubject = `${schoolName}: `;
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState("");
  const message = [subject.trim(), body.trim()].filter(Boolean).join("\n");
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [reachableOnly, setReachableOnly] = useState(false);
  /** "See who": only the chosen students no text can reach. */
  const [skippedOnly, setSkippedOnly] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  // Ask before leaving with a message or a selection not yet sent (MS-19).
  useUnsavedGuard(
    !sent && (subject.trim() !== initialSubject.trim() || body.trim() !== "" || selected.size > 0),
    "Leave without sending? The message and the parents you chose will be lost.",
  );

  const deferredSearch = useDeferredValue(search);
  // The plan follows the ticks a moment behind, so ticking stays quick.
  const deferredSelected = useDeferredValue(selected);

  const reach = useMemo(
    () => new Map(candidates.map((candidate) => [candidate.id, reachOf(candidate)])),
    [candidates],
  );

  const matching = useMemo(() => {
    const needle = deferredSearch.trim().toLowerCase();

    return candidates.filter((candidate) => {
      if (skippedOnly) {
        return selected.has(candidate.id) && reach.get(candidate.id) !== "ok";
      }

      if (classFilter === NOT_ENROLLED ? candidate.classId !== null : classFilter && candidate.classId !== classFilter) {
        return false;
      }

      if (reachableOnly && reach.get(candidate.id) !== "ok") {
        return false;
      }

      if (!needle) return true;

      return [candidate.name, candidate.studentNumber, candidate.parent1Name ?? "", candidate.parent1Phone ?? ""]
        .some((value) => value.toLowerCase().includes(needle));
    });
  }, [candidates, classFilter, deferredSearch, reach, reachableOnly, skippedOnly, selected]);

  const selectedInMatch = matching.filter((candidate) => selected.has(candidate.id)).length;
  const allMatchingSelected = matching.length > 0 && selectedInMatch === matching.length;

  // In roster order, which is the order sent to the server, so the student a
  // shared number is attached to here is the one the server picks too.
  const plan = useMemo(
    () => planRecipients(candidates.filter((candidate) => deferredSelected.has(candidate.id))),
    [candidates, deferredSelected],
  );

  const sharedCovered = plan.recipients.reduce((sum, recipient) => sum + recipient.alsoCovers.length, 0);
  const skipped = plan.noNumber.length + plan.invalidNumber.length;

  const sentBody = composeBroadcast(message, contactPhone);
  const segments = smsSegments(sentBody) ?? 0;
  const units = gsm7Length(sentBody) ?? 0;
  const perParent = segments || 1;
  const folded = composeBroadcast(message) !== message.replace(/\r\n?/g, "\n").trim();
  const bodyError =
    sentBody.length === 0 || body.trim().length === 0
      ? "Write the message first."
      : segments > BROADCAST_MAX_SEGMENTS
        ? `Too long: keep it to ${BROADCAST_MAX_SEGMENTS} SMS or fewer.`
        : null;

  const recipients = plan.recipients.length;
  const billed = recipients * perParent;
  const balanceAfter = walletBalance - billed;
  const short = billed > walletBalance;
  const recipientError =
    recipients === 0
      ? selected.size === 0
        ? "Choose at least one student's parent."
        : "None of the chosen students has a Parent 1 number this can dial."
      : recipients > BROADCAST_MAX_RECIPIENTS
        ? `One message can go to at most ${BROADCAST_MAX_RECIPIENTS} parents. Send to fewer ${wording.classes} at a time.`
        : short
          ? walletBalance <= 0
            ? "The message wallet is empty."
            : `This needs ${formatNumber(billed)} SMS and the wallet has ${formatNumber(walletBalance)}. Choose fewer parents or shorten the message.`
          : null;
  const blocked = bodyError ?? recipientError;
  // Still catching up with the last tick: wait before allowing Send.
  const settling = deferredSelected !== selected;

  const toggle = useCallback((id: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  function toggleMatching(checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const candidate of matching) {
        if (checked) next.add(candidate.id);
        else next.delete(candidate.id);
      }
      return next;
    });
  }

  function onSend() {
    startTransition(async () => {
      const result = await sendBroadcastAction(schoolId, {
        body: message,
        studentIds: candidates.filter((candidate) => selected.has(candidate.id)).map((candidate) => candidate.id),
      }).catch(() => ({
        ok: false as const,
        error: "The message was not sent: the connection dropped. Nothing was charged; try again.",
      }));

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(
        `Sending to ${result.recipients} ${result.recipients === 1 ? "parent" : "parents"}.`,
      );
      setSent(true);
      setConfirming(false);
      router.push(`/schools/${schoolId}/messaging/${result.broadcastId}`);
    });
  }

  const visible = matching.slice(0, VISIBLE_ROWS);
  const filtersActive = Boolean(search || classFilter || reachableOnly);
  const parentsWord = (count: number) => (count === 1 ? "parent" : "parents");

  /** Why Send is blocked, in danger tone with a way forward (MS-13). */
  const blockedNote = blocked ? (
    <p role="status" className="flex items-start gap-1.5 text-sm text-danger-strong">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {blocked}
        {!bodyError && short ? (
          <>
            {" "}
            <Link
              href={`/schools/${schoolId}/messaging`}
              className="font-medium underline underline-offset-2"
            >
              Request more SMS
            </Link>
          </>
        ) : null}
      </span>
    </p>
  ) : null;

  /** The arithmetic, from values already computed (MS-11, MS-12). */
  const costLines = (
    <dl className="space-y-1.5 text-sm">
      <div className="flex justify-between gap-2">
        <dt className="text-muted-foreground">
          {formatNumber(recipients)} {parentsWord(recipients)} × {perParent} SMS
        </dt>
        <dd className={cn("font-medium tabular-nums", short && "text-danger-strong")}>
          {formatNumber(billed)} SMS
        </dd>
      </div>
      <div className="flex justify-between gap-2">
        <dt className="text-muted-foreground">Balance after sending</dt>
        <dd className={cn("font-semibold tabular-nums", short && "text-danger-strong")}>
          {short ? "Not enough SMS" : `${formatNumber(balanceAfter)} SMS`}
        </dd>
      </div>
    </dl>
  );

  const reviewButton = (
    <Button
      type="button"
      onClick={() => setConfirming(true)}
      disabled={Boolean(blocked) || pending || settling}
    >
      <Send />
      Review and send
    </Button>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-6">
        {/* The message first, then who receives it (asked for 2026-12-16). */}
        <section aria-labelledby="compose-message" className="space-y-2">
          <h2 id="compose-message" className="text-base font-semibold">
            Message
          </h2>
          {/* One box: the subject, a line, then the body. The box carries the
              border and the focus ring; the two fields inside have neither. */}
          <div
            className={cn(
              "overflow-hidden rounded-lg border border-input transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring",
              bodyError !== null && message.length > 0 && "border-destructive",
            )}
          >
            <div className="flex items-center gap-2 px-3">
              <Label htmlFor="broadcast-subject" className="shrink-0 text-sm text-muted-foreground">
                Subject
              </Label>
              <Input
                id="broadcast-subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                aria-describedby="broadcast-body-count"
                className="border-0 px-0 font-medium focus-visible:ring-0"
              />
            </div>
            <div className="border-t border-border" aria-hidden />
            <Label htmlFor="broadcast-body" className="sr-only">
              Body
            </Label>
            <Textarea
              id="broadcast-body"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={4}
              placeholder="Write the message"
              aria-invalid={bodyError !== null && message.length > 0}
              aria-describedby="broadcast-body-count"
              className="min-h-28 rounded-none border-0 px-3 focus-visible:ring-0 aria-invalid:ring-0"
            />
          </div>
          <p
            id="broadcast-body-count"
            className={cn(
              "text-sm",
              segments > BROADCAST_MAX_SEGMENTS
                ? "text-danger-strong"
                : segments > 1
                  ? "text-warning-strong"
                  : "text-muted-foreground",
            )}
          >
            {formatNumber(units)} characters · {perParent} SMS per parent
            {segments > 1 ? " — each part is billed separately" : ""}
          </p>
          <MultiPartWarning
            segments={segments}
            units={units}
            recipients={recipients}
            billed={billed}
            hasContactLine={Boolean(contactPhone)}
          />
          {(folded || contactPhone) && sentBody.length > 0 ? (
            <div className="rounded-lg border border-border bg-secondary/50 px-3 py-2">
              <p className="text-xs font-medium text-muted-foreground">
                Sent as
                {contactPhone ? " (a number to call back is added as the last line" : " ("}
                {contactPhone && folded ? "; " : ""}
                {folded ? "some characters are simplified so it stays one SMS alphabet" : ""})
              </p>
              <p className="mt-1 text-sm whitespace-pre-wrap">{sentBody}</p>
            </div>
          ) : null}
        </section>

        <section aria-labelledby="compose-recipients" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="compose-recipients" className="text-base font-semibold">
              Recipients
            </h2>
            <p className="text-sm text-muted-foreground">
              Active students, by Parent 1&apos;s number on record.
            </p>
          </div>

          {skippedOnly ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning-strong">
              <span>
                The {formatNumber(skipped)} chosen {skipped === 1 ? "student" : "students"} no
                text can reach. Correct a number on the student&apos;s record.
              </span>
              <Button type="button" variant="outline" size="sm" onClick={() => setSkippedOnly(false)}>
                <X /> Back to all
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search student, ID, parent or number"
                  aria-label="Search students"
                  className="pl-9"
                />
              </div>
              <NativeSelect
                aria-label={`Filter by ${wording.class}`}
                value={classFilter}
                onChange={(event) => setClassFilter(event.target.value)}
                className="sm:w-48"
              >
                <option value="">All {wording.classes}</option>
                {classes.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
                <option value={NOT_ENROLLED}>Not enrolled</option>
              </NativeSelect>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm whitespace-nowrap">
                <Checkbox
                  checked={reachableOnly}
                  onCheckedChange={(checked) => setReachableOnly(checked)}
                />
                With a number only
              </label>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="text-muted-foreground" aria-live="polite">
              {formatNumber(matching.length)} matching
              {filtersActive || skippedOnly ? "" : " — every active student"}
              {selectedInMatch > 0 ? ` · ${formatNumber(selectedInMatch)} of them chosen` : ""}
            </p>
            {selected.size > 0 ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => { setSelected(new Set()); setSkippedOnly(false); }}>
                <X />
                Clear all {formatNumber(selected.size)} chosen
              </Button>
            ) : null}
          </div>

          <Card className="gap-0 overflow-hidden py-0">
            {/* Select all, and the column heads from md. */}
            <label className="grid min-h-11 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-3 border-b border-border bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground md:grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <Checkbox
                checked={allMatchingSelected}
                indeterminate={selectedInMatch > 0 && !allMatchingSelected}
                onCheckedChange={(checked) => toggleMatching(checked)}
                disabled={matching.length === 0}
                aria-label={
                  allMatchingSelected
                    ? `Unselect all ${matching.length} matching students`
                    : `Select all ${matching.length} matching students`
                }
              />
              <span>
                <span className="md:hidden">Select all {formatNumber(matching.length)}</span>
                <span className="hidden md:inline">Student</span>
              </span>
              <span className="hidden md:inline">Class</span>
              <span className="hidden md:inline">Parent 1</span>
              <span className="hidden md:inline">Number</span>
            </label>
            {visible.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                {candidates.length === 0
                  ? "There are no active students at this school yet."
                  : "No students match those filters."}
              </p>
            ) : (
              <ul aria-label="Students whose parents can be messaged" className="divide-y divide-border">
                {visible.map((candidate) => (
                  <RecipientRow
                    key={candidate.id}
                    candidate={candidate}
                    state={reach.get(candidate.id)}
                    checked={selected.has(candidate.id)}
                    onToggle={toggle}
                  />
                ))}
              </ul>
            )}
            {matching.length > visible.length ? (
              <p className="border-t border-border px-4 py-2 text-sm text-muted-foreground">
                Showing the first {VISIBLE_ROWS} of {formatNumber(matching.length)}. Narrow
                the search to see the rest — the select-all box above still
                covers all {formatNumber(matching.length)}.
              </p>
            ) : null}
          </Card>
        </section>
      </div>

      {/* The full summary beside the form on desktop. */}
      <aside aria-label="Summary" className="hidden lg:sticky lg:top-20 lg:block lg:self-start">
        <Card className="gap-4 px-4">
          <div className="flex items-center gap-2">
            <span className={cn("flex size-9 items-center justify-center rounded-lg", getFeature("messaging").accent.icon)}>
              <Users className="size-4.5" aria-hidden />
            </span>
            <div>
              <p className="text-2xl font-semibold tabular-nums">{formatNumber(recipients)}</p>
              <p className="text-sm text-muted-foreground">
                {parentsWord(recipients)} will receive it
              </p>
            </div>
          </div>

          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Students chosen</dt>
              <dd className="tabular-nums">{formatNumber(selected.size)}</dd>
            </div>
            {sharedCovered > 0 ? (
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Siblings sharing a number</dt>
                <dd className="tabular-nums">{formatNumber(sharedCovered)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">SMS in the wallet now</dt>
              <dd className="tabular-nums">{formatNumber(walletBalance)}</dd>
            </div>
          </dl>

          <div className="border-t border-border pt-3">{costLines}</div>

          {skipped > 0 ? (
            <p className="text-sm text-warning-strong">
              {formatNumber(skipped)} {skipped === 1 ? "parent" : "parents"} skipped (no usable
              phone).{" "}
              <button
                type="button"
                onClick={() => setSkippedOnly(true)}
                className="font-medium underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                See who
              </button>
            </p>
          ) : null}

          {blockedNote}

          {reviewButton}
        </Card>
      </aside>

      {/* On a phone the cost and Send stay at the bottom of the screen (MS-10). */}
      <div
        data-print="hide"
        className="sticky bottom-0 z-20 -mx-4 space-y-2 border-t border-border bg-card px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_12px_-6px_rgb(0_0_0/0.15)] sm:-mx-6 sm:px-6 lg:hidden"
      >
        {costLines}
        {skipped > 0 ? (
          <p className="text-sm text-warning-strong">
            {formatNumber(skipped)} skipped (no usable phone).{" "}
            <button
              type="button"
              onClick={() => {
                setSkippedOnly(true);
                document.getElementById("compose-recipients")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="font-medium underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              See who
            </button>
          </p>
        ) : null}
        {blockedNote}
        <div className="grid">{reviewButton}</div>
      </div>

      <Dialog
        open={confirming}
        onOpenChange={(next) => {
          // Not while sending: the result would be lost (MS-15).
          if (pending) return;
          setConfirming(next);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Send to {formatNumber(recipients)} {parentsWord(recipients)}?
            </DialogTitle>
            <DialogDescription>
              A message cannot be recalled once it is sent. Any that fail are
              returned to the wallet.
            </DialogDescription>
          </DialogHeader>

          {/* Restated at the point of sending (messaging.md). */}
          <dl className="space-y-1.5 rounded-lg border border-border px-3 py-2 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Parents</dt>
              <dd className="tabular-nums">{formatNumber(recipients)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">SMS each</dt>
              <dd className="tabular-nums">{perParent}</dd>
            </div>
            <div className="flex justify-between gap-2 font-medium">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatNumber(billed)} SMS</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Balance after sending</dt>
              <dd className="tabular-nums">{formatNumber(balanceAfter)} SMS</dd>
            </div>
          </dl>

          <div className="rounded-lg border border-border bg-secondary/50 px-3 py-2">
            <p className="text-xs font-medium text-muted-foreground">Message</p>
            <p className="mt-1 text-sm whitespace-pre-wrap">{sentBody}</p>
          </div>

          <MultiPartWarning
            segments={segments}
            units={units}
            recipients={recipients}
            billed={billed}
            hasContactLine={Boolean(contactPhone)}
          />

          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" disabled={pending} />}>
              Cancel
            </DialogClose>
            <Button type="button" onClick={onSend} pending={pending} pendingLabel="Sending…">
              <Send />
              Send {formatNumber(billed)} SMS
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
