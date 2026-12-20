import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Text, View } from "react-native";

import { runAction, useView } from "../../../../api/school";
import { fmtDateTime, fmtMinute } from "../../../../lib/format";
import { useFrame } from "../../../../school/frame";
import { Button, Choices, Field, Notice, Screen } from "../../../../ui/components";
import { Body, notify, Panel, Section, Spinner } from "../../../../ui/kit";
import { colors, space } from "../../../../ui/theme";

type Break = { name: string; afterPeriod: number; minutes: number };
type Day = { startMinute: number; periods: number; breaks: Break[] };
type Plan = { periodMinutes: number; teachingDays: number[]; usual: Day; changedDays: { weekday: number; day: Day }[] };
type Data = {
  academicYear: { name: string } | null;
  section: { key: string; label: string; saved: { plan: Plan; version: string; updatedAt: string; updatedByName: string | null } | null; starting: Plan; startingFrom: string } | null;
  limits: { periodMinutes: [number, number]; periods: [number, number]; breakMinutes: [number, number]; breaksMax: number; day: [number, number] };
  weekdays: { value: number; label: string; short: string }[];
};

/** Text boxes hold what is typed; numbers are read when saving. */
type DraftDay = { start: string; periods: string; breaks: { name: string; afterPeriod: string; minutes: string }[] };

function toDraft(day: Day): DraftDay {
  return {
    start: fmtMinute(day.startMinute),
    periods: String(day.periods),
    breaks: day.breaks.map((b) => ({ name: b.name, afterPeriod: String(b.afterPeriod), minutes: String(b.minutes) })),
  };
}

function minuteOf(text: string) {
  const match = /^(\d{1,2})[:.h]?(\d{2})$/.exec(text.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : Number.NaN;
}

function fromDraft(day: DraftDay): Day {
  return {
    startMinute: minuteOf(day.start),
    periods: Number(day.periods),
    breaks: day.breaks.map((b) => ({ name: b.name.trim(), afterPeriod: Number(b.afterPeriod), minutes: Number(b.minutes) })),
  };
}

const USUAL = 0;

/** A section's bell schedule: period length, teaching days, the usual day with its breaks, and any day that runs differently. */
export default function BellScheduleEditor() {
  const { section } = useLocalSearchParams<{ section: string }>();
  const { area } = useFrame();
  const { data, error } = useView<Data>(area, "timetable.bellSchedule", { section });
  const [periodMinutes, setPeriodMinutes] = useState("");
  const [teachingDays, setTeachingDays] = useState<number[]>([]);
  const [days, setDays] = useState<Record<number, DraftDay>>({});
  const [editing, setEditing] = useState<number>(USUAL);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data?.section) return;
    const plan = data.section.saved?.plan ?? data.section.starting;
    setPeriodMinutes(String(plan.periodMinutes));
    setTeachingDays(plan.teachingDays);
    setDays({ [USUAL]: toDraft(plan.usual), ...Object.fromEntries(plan.changedDays.map((c) => [c.weekday, toDraft(c.day)])) });
  }, [data]);

  if (error) {
    return (
      <Screen>
        <Notice tone="error">{error.status === 404 ? "Only the Director of Studies and administrators change bell schedules." : error.message}</Notice>
      </Screen>
    );
  }

  if (!data?.section || !days[USUAL]) return <Spinner />;

  const current = days[editing] ?? days[USUAL]!;
  const label = data.section.label;

  function setDay(next: DraftDay) {
    setDays((all) => ({ ...all, [editing]: next }));
  }

  async function save(confirmKey: string | null = null) {
    const plan: Plan = {
      periodMinutes: Number(periodMinutes),
      teachingDays: [...teachingDays].sort(),
      usual: fromDraft(days[USUAL]!),
      changedDays: Object.entries(days)
        .filter(([key]) => Number(key) !== USUAL && teachingDays.includes(Number(key)))
        .map(([key, day]) => ({ weekday: Number(key), day: fromDraft(day) })),
    };
    setBusy(true);

    try {
      const result = await runAction(area, "timetable.saveBellSchedule", {
        args: { section, version: data!.section!.saved?.version ?? undefined, input: plan, confirmKey: confirmKey ?? undefined },
      });

      if (result.ok) {
        notify(`${label}'s bell schedule saved.${Number(result.moved) ? ` ${result.moved} lessons moved.` : ""}${Number(result.removed) ? ` ${result.removed} lessons removed.` : ""}`);
        router.back();
        return;
      }

      setProblems((result.problems as Record<string, string> | undefined) ?? {});
      const confirm = result.confirm as { key: string; count: number; examples: string[] } | undefined;

      if (confirm) {
        Alert.alert(`Remove ${confirm.count} lessons?`, `${result.error ?? ""}\n\n${confirm.examples.join("\n")}`, [
          { text: "Cancel", style: "cancel" },
          { text: "Save and remove", style: "destructive", onPress: () => void save(confirm.key) },
        ]);
        return;
      }

      Alert.alert("Not saved", result.error ?? "Check the schedule and try again.");
    } catch (failure) {
      Alert.alert("Not saved", (failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const problemList = Object.values(problems);

  return (
    <Screen>
      <Section title={`${label} bell schedule`} sub={data.academicYear ? `Academic year ${data.academicYear.name}` : undefined}>
        {data.section.saved ? (
          <Body muted>
            Last saved {fmtDateTime(data.section.saved.updatedAt)}
            {data.section.saved.updatedByName ? ` by ${data.section.saved.updatedByName}` : ""}.
          </Body>
        ) : (
          <Body muted>Not saved yet. This starts from {data.section.startingFrom === "default" ? "the usual school day" : "another section's schedule"}.</Body>
        )}
        {problemList.length > 0 ? <Notice tone="error">{problemList.join("\n")}</Notice> : null}
        <Field
          label="Period length, minutes"
          keyboardType="number-pad"
          value={periodMinutes}
          onChangeText={setPeriodMinutes}
          hint={`${data.limits.periodMinutes[0]} to ${data.limits.periodMinutes[1]}`}
        />
        <Text style={{ fontWeight: "500", color: colors.text }}>Teaching days</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          {data.weekdays.map((day) => {
            const on = teachingDays.includes(day.value);
            return (
              <Button
                key={day.value}
                label={`${on ? "✓ " : ""}${day.short}`}
                variant={on ? "primary" : "secondary"}
                onPress={() => setTeachingDays((all) => (on ? all.filter((d) => d !== day.value) : [...all, day.value]))}
              />
            );
          })}
        </View>
      </Section>

      <Section title="Day plans" sub="The usual day, and any teaching day that runs differently.">
        <Choices
          options={[{ value: String(USUAL), label: "Usual day" }, ...data.weekdays.filter((d) => teachingDays.includes(d.value)).map((d) => ({ value: String(d.value), label: d.short }))]}
          value={String(editing)}
          onChange={(value) => setEditing(Number(value))}
        />
        {editing !== USUAL && !days[editing] ? (
          <Panel>
            <Body>{data.weekdays.find((d) => d.value === editing)?.label} runs as the usual day.</Body>
            <Button label="Make it run differently" variant="secondary" onPress={() => setDays((all) => ({ ...all, [editing]: JSON.parse(JSON.stringify(all[USUAL]!)) as DraftDay }))} />
          </Panel>
        ) : (
          <>
            {editing !== USUAL ? (
              <Button
                label="Run it as the usual day"
                variant="secondary"
                onPress={() =>
                  setDays((all) => {
                    const next = { ...all };
                    delete next[editing];
                    return next;
                  })
                }
              />
            ) : null}
            <Field label="First period starts" value={current.start} onChangeText={(start) => setDay({ ...current, start })} hint="24-hour time, such as 07:30" />
            <Field label="Periods" keyboardType="number-pad" value={current.periods} onChangeText={(periods) => setDay({ ...current, periods })} />
            {current.breaks.map((item, index) => (
              <Panel key={index}>
                <Field label={`Break ${index + 1} name`} value={item.name} onChangeText={(name) => setDay({ ...current, breaks: current.breaks.map((b, i) => (i === index ? { ...b, name } : b)) })} />
                <Field
                  label="After period"
                  keyboardType="number-pad"
                  value={item.afterPeriod}
                  onChangeText={(afterPeriod) => setDay({ ...current, breaks: current.breaks.map((b, i) => (i === index ? { ...b, afterPeriod } : b)) })}
                />
                <Field
                  label="Minutes"
                  keyboardType="number-pad"
                  value={item.minutes}
                  onChangeText={(minutes) => setDay({ ...current, breaks: current.breaks.map((b, i) => (i === index ? { ...b, minutes } : b)) })}
                />
                <Button label="Remove this break" variant="secondary" onPress={() => setDay({ ...current, breaks: current.breaks.filter((_, i) => i !== index) })} />
              </Panel>
            ))}
            {current.breaks.length < data.limits.breaksMax ? (
              <Button label="Add a break" variant="secondary" onPress={() => setDay({ ...current, breaks: [...current.breaks, { name: "", afterPeriod: "", minutes: "" }] })} />
            ) : null}
          </>
        )}
      </Section>

      <Button label="Save bell schedule" busy={busy} onPress={() => void save()} />
      <Body muted>Lessons that still fit keep their period. If the change leaves some without a period, you are asked before they are removed.</Body>
    </Screen>
  );
}
