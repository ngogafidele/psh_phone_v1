"use client";

import { ListChecks, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  addFromRtbAction,
  loadRtbLevelAction,
  type RtbLevelView,
} from "@/app/schools/[schoolId]/(workspace)/studies/rtb-actions";
import { Callout } from "@/components/shared/callout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { formatNumber } from "@/lib/format";
import type { RtbKind, RtbTradeIndex } from "@/lib/rtb-list";
import { toast } from "@/lib/toast";

type Choice = RtbLevelView["choices"][number];

const GROUPS: { kind: RtbKind; title: string; note?: string }[] = [
  { kind: "COMPLEMENTARY", title: "Complementary modules", note: "Every trade at this level shares them." },
  { kind: "GENERAL", title: "General modules" },
  { kind: "SPECIFIC", title: "Specific modules" },
];

/**
 * "Add from the RTB list" (TVET Studies stage 4, 2026-12-09): pick one of
 * RTB's trades and an RTQF level, tick modules, and add them. The page sends
 * only the list of trades; a level's modules are loaded when chosen
 * (`loadRtbLevelAction`), each marked when the school already has it. Every
 * module not yet added starts ticked. What is added is the school's own, to
 * edit, rename or switch off.
 */
export function RtbListDialog({ schoolId, trades }: { schoolId: string; trades: RtbTradeIndex[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tradeName, setTradeName] = useState("");
  const [level, setLevel] = useState("");
  const [view, setView] = useState<RtbLevelView | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [saving, startSaving] = useTransition();

  const trade = trades.find((entry) => entry.name === tradeName) ?? null;
  const sectors = [...new Set(trades.map((entry) => entry.sector))];

  function reset() {
    setTradeName("");
    setLevel("");
    setView(null);
    setTicked(new Set());
    setError(null);
  }

  function load(nextTrade: string, nextLevel: string) {
    setView(null);
    setTicked(new Set());
    setError(null);
    if (!nextTrade || !nextLevel) return;

    startLoading(async () => {
      const result = await loadRtbLevelAction(schoolId, { trade: nextTrade, level: nextLevel });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setView({ choices: result.choices, schoolTrade: result.schoolTrade });
      setTicked(new Set(result.choices.filter((choice) => !choice.added).map((choice) => choice.key)));
    });
  }

  function onTrade(name: string) {
    setTradeName(name);
    // Keep the level when the new trade has it; else its first.
    const levels = trades.find((entry) => entry.name === name)?.levels ?? [];
    const next = levels.map(String).includes(level) ? level : levels.length > 0 ? String(levels[0]) : "";
    setLevel(next);
    load(name, next);
  }

  function toggle(key: string, on: boolean) {
    setTicked((current) => {
      const next = new Set(current);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function setGroup(choices: Choice[], on: boolean) {
    setTicked((current) => {
      const next = new Set(current);
      for (const choice of choices) {
        if (choice.added) continue;
        if (on) next.add(choice.key);
        else next.delete(choice.key);
      }
      return next;
    });
  }

  function onAdd() {
    setError(null);
    startSaving(async () => {
      const result = await addFromRtbAction(schoolId, { trade: tradeName, level: level as "3" | "4" | "5", keys: [...ticked] });
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      const modules = `${formatNumber(result.added)} ${result.added === 1 ? "module" : "modules"}`;
      toast.success(
        result.added === 0
          ? "Nothing to add: the school already has those modules."
          : `Added ${modules} to Level ${level}${result.tradeAdded ? `, and the trade ${result.tradeName}` : ""}.`,
      );
      setOpen(false);
      reset();
      router.refresh();
    });
  }

  const switchedOff = view?.schoolTrade && !view.schoolTrade.isActive;
  const count = ticked.size;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        setOpen(next);
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <ListChecks /> Add from the RTB list
          </Button>
        }
      />
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add from the RTB list</DialogTitle>
          <DialogDescription>
            Choose one of RTB&apos;s trades and an RTQF level, then tick the modules to add. Each becomes one of this
            school&apos;s modules, which you can still edit, rename or switch off. It is a starting list, not a limit.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
          <Field>
            <FieldLabel htmlFor="rtb-trade">Trade</FieldLabel>
            <NativeSelect id="rtb-trade" value={tradeName} onChange={(event) => onTrade(event.target.value)}>
              <option value="">Choose a trade</option>
              {sectors.map((sector) => (
                <optgroup key={sector} label={sector}>
                  {trades
                    .filter((entry) => entry.sector === sector)
                    .map((entry) => (
                      <option key={entry.name} value={entry.name}>
                        {entry.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="rtb-level">RTQF level</FieldLabel>
            <NativeSelect
              id="rtb-level"
              value={level}
              disabled={!trade}
              onChange={(event) => {
                setLevel(event.target.value);
                load(tradeName, event.target.value);
              }}
            >
              {trade ? null : <option value="">—</option>}
              {trade?.levels.map((entry) => (
                <option key={entry} value={String(entry)}>
                  Level {entry}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>

        {trade ? (
          <p className="text-sm text-muted-foreground">
            {trade.sector}
            {trade.code ? ` · RTB code ${trade.code}` : ""}
            {view
              ? view.schoolTrade
                ? ` · This school's trade "${view.schoolTrade.name}" gets its modules.`
                : " · The trade is added to this school with its modules."
              : ""}
          </p>
        ) : null}

        {switchedOff ? (
          <Callout tone="warning">
            This school&apos;s trade &quot;{view?.schoolTrade?.name}&quot; is switched off. Switch it on under Trades to
            add its modules.
          </Callout>
        ) : null}
        {error ? <Callout tone="danger">{error}</Callout> : null}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-lg ring-1 ring-border">
          {loading ? (
            <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Loading the modules…
            </p>
          ) : !view ? (
            <p className="p-4 text-sm text-muted-foreground">Choose a trade to see its modules.</p>
          ) : (
            GROUPS.map((group) => {
              const choices = view.choices.filter((choice) => choice.kind === group.kind);
              if (choices.length === 0) return null;
              const open = choices.filter((choice) => !choice.added);
              const allOn = open.length > 0 && open.every((choice) => ticked.has(choice.key));

              return (
                <section key={group.kind} aria-label={group.title} className="border-b border-border last:border-b-0">
                  <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-muted px-3 py-2">
                    <div>
                      <h3 className="text-sm font-semibold">{group.title}</h3>
                      {group.note ? <p className="text-xs text-muted-foreground">{group.note}</p> : null}
                    </div>
                    {open.length > 0 ? (
                      <Button variant="ghost" size="sm" onClick={() => setGroup(choices, !allOn)}>
                        {allOn ? "Untick all" : "Tick all"}
                      </Button>
                    ) : null}
                  </div>
                  <ul>
                    {choices.map((choice) => {
                      const id = `rtb-${choice.key}`;
                      return (
                        <li key={choice.key} className="flex items-start gap-3 px-3 py-2 odd:bg-card even:bg-muted/40">
                          <Checkbox
                            id={id}
                            className="mt-0.5"
                            checked={choice.added || ticked.has(choice.key)}
                            disabled={choice.added || Boolean(switchedOff)}
                            onCheckedChange={(on) => toggle(choice.key, on)}
                          />
                          <label htmlFor={id} className="min-w-0 flex-1 text-sm">
                            <span className="block leading-snug">
                              {choice.code ? <span className="mr-2 font-mono text-xs">{choice.code}</span> : null}
                              {choice.name}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {formatNumber(choice.credits)} {choice.credits === 1 ? "credit" : "credits"} · weight{" "}
                              {formatNumber(choice.credits * 10)}
                              {choice.added ? " · Already added" : ""}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })
          )}
        </div>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" type="button">Cancel</Button>} />
          <Button type="button" onClick={onAdd} disabled={!view || count === 0 || saving || loading || Boolean(switchedOff)}>
            {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {count === 0 ? "Add modules" : `Add ${formatNumber(count)} ${count === 1 ? "module" : "modules"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
