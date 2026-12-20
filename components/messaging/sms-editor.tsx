"use client";

import { Eye, Loader2, RotateCcw } from "lucide-react";
import { useId, useState, useTransition } from "react";

import { MultiPartWarning } from "@/components/messaging/multi-part-warning";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { NoticePreview } from "@/lib/actions/notice-texts";
import { formatNumber } from "@/lib/format";
import {
  BROADCAST_MAX_SEGMENTS,
  composeBroadcast,
  contactFooter,
  gsm7Length,
  smsSegments,
} from "@/lib/messaging/templates";
import { cn } from "@/lib/utils";

type Loaded = Extract<NoticePreview, { ok: true }>;

/**
 * The text Parent 1 will get, shown and editable before it goes
 * (2026-10-30): administrators and System Monitors only; staff never see it.
 *
 * Opens on request with the standard text the server would compose from the
 * form as it is now (`load`). Left unedited, nothing is sent with the form
 * and the server composes the standard text itself, so the points are as
 * they stand when it is saved. Edited, `onEditedChange` hands the words to
 * the form, and the server checks them again and adds its own `Tel:` line.
 *
 * A record whose last text was edited opens on that wording (`remembered`,
 * 2026-11-11), which counts as edited, so it goes as written; Start again
 * asks `load(true)` for the standard text from the form.
 */
export function SmsEditor({
  load,
  onEditedChange,
  error,
}: {
  /** `fresh`: the standard text from the form, not a remembered wording. */
  load: (fresh: boolean) => Promise<NoticePreview>;
  onEditedChange: (text: string | null) => void;
  /** The server's refusal of an edited text. */
  error?: string;
}) {
  const id = useId();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [text, setText] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function open(fresh: boolean) {
    startTransition(async () => {
      const result = await load(fresh);

      if (!result.ok) {
        setLoadError(result.error);
        return;
      }

      setLoadError(null);
      setLoaded(result);
      setText(result.words);
      onEditedChange(result.words === result.standardWords ? null : result.words);
    });
  }

  if (!loaded) {
    return (
      <div className="mt-2 space-y-1">
        <Button type="button" variant="outline" size="sm" onClick={() => open(false)} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Eye />}
          See and edit the SMS
        </Button>
        {loadError ? <p className="text-xs text-danger-strong">{loadError}</p> : null}
      </div>
    );
  }

  const edited = text !== loaded.standardWords;
  const lastLine = edited ? contactFooter(loaded.contactPhone) : loaded.standardLine;
  const sent = edited
    ? composeBroadcast(text, loaded.contactPhone)
    : `${loaded.words}${loaded.standardLine ? `\n${loaded.standardLine}` : ""}`;
  const segments = smsSegments(sent) ?? 0;
  const units = gsm7Length(sent) ?? 0;
  const problem =
    sent.trim().length === 0
      ? "Write the text, or untick Text Parent 1."
      : segments > BROADCAST_MAX_SEGMENTS
        ? `Too long: keep it to ${BROADCAST_MAX_SEGMENTS} SMS or fewer.`
        : null;

  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          SMS to Parent 1
        </label>
        <Button type="button" variant="ghost" size="xs" onClick={() => open(true)} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <RotateCcw />}
          Start again from the form
        </Button>
      </div>

      <Textarea
        id={id}
        value={text}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          onEditedChange(next === loaded.standardWords ? null : next);
        }}
        rows={5}
        aria-invalid={Boolean(problem || error)}
        aria-describedby={`${id}-help`}
      />

      <div id={`${id}-help`} className="space-y-1 text-xs text-muted-foreground">
        <p>
          {lastLine ? (
            <>
              Last line, added automatically: <span className="font-medium text-foreground">{lastLine}</span>
            </>
          ) : (
            "No phone number is on file for you or an administrator, so none is added."
          )}
        </p>
        <p className={cn(problem ? "text-danger-strong" : segments > 1 ? "text-warning-strong" : undefined)}>
          {formatNumber(units)} characters · {segments || 1} SMS ·{" "}
          {edited && loaded.remembered && text === loaded.words
            ? "The last edited text about this violation. Changed the form? Start again for the standard text with its details."
            : edited
            ? "Edited: your words are sent instead of the standard text."
            : "The standard text. Changed the form? Start again to see it as it will be."}
        </p>
        {problem ? <p className="text-danger-strong">{problem}</p> : null}
        {error ? <p className="text-danger-strong">{error}</p> : null}
      </div>

      <MultiPartWarning
        segments={segments}
        units={units}
        recipients={1}
        billed={segments}
        hasContactLine={Boolean(lastLine)}
      />
    </div>
  );
}
