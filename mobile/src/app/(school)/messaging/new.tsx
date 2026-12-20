import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, View } from "react-native";

import { runAction } from "../../../api/school";
import { useView } from "../../../api/school";
import { fmtNumber } from "../../../lib/format";
import { useFrame } from "../../../school/frame";
import { Button, Field, Notice, Screen, Toggle } from "../../../ui/components";
import { Body, Panel, Section, Spinner, notify } from "../../../ui/kit";
import { space } from "../../../ui/theme";

type Candidate = { id: string; name: string; studentNumber: string; parent1Name: string | null; parent1Phone: string | null; classId: string | null; className: string | null };
type Data = {
  candidates: Candidate[];
  classes: { id: string; name: string }[];
  wallet: { balance: number };
  contactPhone: string | null;
  maxRecipients: number;
  maxSelected: number;
};

/** A rough count of SMS for the wording, as the website shows while typing (GSM-7 sizes). */
function segments(text: string) {
  const length = text.length;

  return length === 0 ? 0 : length <= 160 ? 1 : Math.ceil(length / 153);
}

/**
 * A new message to the parents chosen, by class or one family at a time.
 * The server decides who it really reaches (numbers, siblings sharing one,
 * the limit) and charges the wallet, exactly as for the website.
 */
export default function NewMessage() {
  const { frame, area } = useFrame();
  const { data, error } = useView<Data>(area, "messaging.compose");
  const [body, setBody] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const w = frame?.wording;

  const byClass = useMemo(() => {
    const map = new Map<string, Candidate[]>();

    for (const candidate of data?.candidates ?? []) {
      const key = candidate.classId ?? "none";
      map.set(key, [...(map.get(key) ?? []), candidate]);
    }

    return map;
  }, [data]);

  if (error) return <Screen><Notice tone="error">{error.message}</Notice></Screen>;
  if (!data) return <Screen><Spinner /></Screen>;

  const matches = search.trim().length >= 2 ? data.candidates.filter((candidate) => `${candidate.name} ${candidate.studentNumber}`.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 30) : [];
  const toggleMany = (ids: string[], on: boolean) => {
    const next = new Set(chosen);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    setChosen(next);
  };
  const sms = segments(`${body}${data.contactPhone ? `\nTel: ${data.contactPhone}` : ""}`);

  async function send() {
    setBusy(true);

    try {
      const result = await runAction(area, "messaging.send", { args: { input: { body, studentIds: [...chosen] } } });

      if (!result.ok) {
        Alert.alert("Not sent", result.fieldErrors ? Object.values(result.fieldErrors).flat().filter(Boolean).join("\n") || (result.error ?? "") : (result.error ?? "The message was not sent."));
        return;
      }

      notify(`Sending to ${fmtNumber(Number(result.recipients ?? 0))} parents.`);
      router.replace(`/messaging/${String(result.broadcastId)}`);
    } catch (caught) {
      Alert.alert("Not sent", (caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Notice tone={data.wallet.balance > 0 ? "info" : "error"}>{fmtNumber(data.wallet.balance)} SMS left in the wallet. Each parent costs one SMS per part of the message.</Notice>
      <Field
        label="Message"
        multiline
        value={body}
        onChangeText={setBody}
        hint={`${body.length} characters, about ${sms} SMS per parent (3 at most).${data.contactPhone ? ` Your number, ${data.contactPhone}, is added at the end.` : ""}`}
      />

      <Section title={`Parents of whole ${w?.classes ?? "classes"}`}>
        {data.classes.map((entry) => {
          const ids = (byClass.get(entry.id) ?? []).map((candidate) => candidate.id);
          const all = ids.length > 0 && ids.every((id) => chosen.has(id));

          return <Toggle key={entry.id} label={`${entry.name} · ${fmtNumber(ids.length)} students`} value={all} onChange={(on) => toggleMany(ids, on)} />;
        })}
      </Section>

      <Section title="Or one family at a time">
        <Field label="Search by name or student ID" value={search} onChangeText={setSearch} />
        {matches.map((candidate) => (
          <Toggle
            key={candidate.id}
            label={`${candidate.name} · ${candidate.className ?? `No ${w?.class ?? "class"}`}`}
            hint={candidate.parent1Phone ? `${candidate.parent1Name ?? "Parent 1"} · ${candidate.parent1Phone}` : "No Parent 1 number: they cannot be texted"}
            value={chosen.has(candidate.id)}
            onChange={(on) => toggleMany([candidate.id], on)}
          />
        ))}
      </Section>

      <Panel>
        <Body>{fmtNumber(chosen.size)} students chosen.</Body>
        <Body muted>Brothers and sisters with the same Parent 1 number get one text. At most {fmtNumber(data.maxRecipients)} parents a message.</Body>
      </Panel>
      <View style={{ gap: space.sm }}>
        <Button
          label="Send"
          busy={busy}
          disabled={body.trim() === "" || chosen.size === 0}
          onPress={() =>
            Alert.alert("Send this message?", `To the parents of ${fmtNumber(chosen.size)} students. SMS come out of the wallet and cannot be taken back.`, [
              { text: "Cancel", style: "cancel" },
              { text: "Send", onPress: () => void send() },
            ])
          }
        />
        {chosen.size > 0 ? <Button label="Clear the choice" variant="secondary" onPress={() => setChosen(new Set())} /> : null}
      </View>
    </Screen>
  );
}
