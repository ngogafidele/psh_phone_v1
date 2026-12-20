import { useState } from "react";
import { Alert } from "react-native";

import { runAction } from "../../../api/school";
import { fmtNumber, plural } from "../../../lib/format";
import { useFrame } from "../../../school/frame";
import { Button, Notice } from "../../../ui/components";
import { beginTypedDelete, confirmAction, FormModal, useForms, type FieldSpec } from "../../../ui/forms";
import { Badge, Body, Downloads, Empty, Row, Section, ViewScreen } from "../../../ui/kit";

type Trade = { id: string; name: string; sector: string; code: string | null; isActive: boolean; classes: number; modules: number };
type Data = {
  groups: { label: string; levels: { level: string; slug: string; subjects: number }[] }[];
  classes: { id: string; name: string; level: string; studentCount: number }[];
  academicYear: { id: string; name: string } | null;
  canManage: boolean;
  trades: Trade[];
  passLines: { lines: { complementary: number; general: number; specific: number }; source: string; updatedBy: string | null } | null;
  rtbTrades: { name: string; sector: string; code: string | null; levels: string[] }[];
};

const tradeFields: FieldSpec[] = [
  { name: "name", label: "Trade", kind: "text" },
  { name: "sector", label: "Sector", kind: "text" },
  { name: "code", label: "Code", kind: "text", hint: "Letters and digits only." },
];

/** Studies: each level's subjects, the classes' marks, and at TVET the trades and pass lines. */
export default function StudiesHome() {
  const { frame, area } = useFrame();
  const forms = useForms();
  const w = frame?.wording;
  const [rtbBusy, setRtbBusy] = useState(false);

  return (
    <ViewScreen<Data> area={area} view="studies.overview" title="Studies">
      {(data, reload) => {
        async function chooseFromRtb(trade: string, level: string) {
          setRtbBusy(true);

          try {
            const result = await runAction(area, "studies.loadRtbLevel", { args: { trade, level } });

            if (!result.ok) {
              Alert.alert("RTB list", result.error ?? "That list could not be loaded.");
              return;
            }

            const choices = (result.choices as { key: string; name: string; code: string | null; kind: string; credits?: number; added: boolean }[]).filter((choice) => !choice.added);

            if (choices.length === 0) {
              Alert.alert("RTB list", "Every module on this list is already added.");
              return;
            }

            forms.open({
              title: `${trade}, level ${level}`,
              action: "studies.addFromRtb",
              intro: <Body muted>Tick the modules to add. Their titles, codes, kinds and credits come from the RTB list.</Body>,
              fields: [
                {
                  name: "keys",
                  label: "Modules",
                  kind: "multiselect",
                  options: choices.map((choice) => ({ value: choice.key, label: `${choice.name}${choice.code ? ` (${choice.code})` : ""}`, hint: choice.kind === "COMPLEMENTARY" ? "Complementary" : "The trade's own" })),
                },
              ],
              initial: { keys: choices.map((choice) => choice.key) },
              prepare: (values) => ({ args: { input: { trade, level, keys: values.keys } } }),
              submitLabel: "Add modules",
              onDone: (added) => {
                Alert.alert("Modules added", `${fmtNumber(Number(added.added ?? 0))} added${added.skipped ? `, ${fmtNumber(Number(added.skipped))} already there` : ""}.${added.tradeAdded ? ` The trade ${String(added.tradeName)} was added too.` : ""}`);
                void reload();
              },
            });
          } finally {
            setRtbBusy(false);
          }
        }

        return (
          <>
            {data.groups.map((group) => (
              <Section key={group.label} title={group.label}>
                {group.levels.map((entry) => (
                  <Row key={entry.slug} title={entry.level} lines={[plural(entry.subjects, w?.subject ?? "subject", w?.subjects ?? "subjects")]} href={`/studies/level/${entry.slug}`} />
                ))}
              </Section>
            ))}

            <Section title={`Marks by ${w?.class ?? "class"}`} sub={data.academicYear ? `Academic year ${data.academicYear.name}` : undefined}>
              {data.classes.length === 0 ? (
                <Empty title={`No ${w?.classes ?? "classes"} this year`}>Create them in Students first.</Empty>
              ) : (
                data.classes.map((entry) => (
                  <Row key={entry.id} title={entry.name} lines={[`${entry.level} · ${fmtNumber(entry.studentCount)} students`]} href={`/studies/class/${entry.id}`} />
                ))
              )}
            </Section>

            {w?.isTvet ? (
              <Section
                title="Trades"
                action={
                  data.canManage ? (
                    <Button
                      label="Add trade"
                      variant="secondary"
                      onPress={() => forms.open({ title: "Add trade", action: "studies.createTrade", fields: tradeFields, success: "Trade added.", onDone: reload })}
                    />
                  ) : undefined
                }
              >
                {data.trades.length === 0 ? <Body muted>No trades yet.</Body> : null}
                {data.trades.map((trade) => (
                  <Row
                    key={trade.id}
                    muted={!trade.isActive}
                    title={`${trade.name}${trade.code ? ` (${trade.code})` : ""}`}
                    lines={[trade.sector, `${plural(trade.classes, w?.class ?? "class", w?.classes ?? "classes")} · ${plural(trade.modules, "module", "modules")}`]}
                    right={<Badge tone={trade.isActive ? "success" : "neutral"}>{trade.isActive ? "Offered" : "Switched off"}</Badge>}
                    onPress={
                      data.canManage
                        ? () =>
                            forms.open({
                              title: `Edit ${trade.name}`,
                              action: "studies.updateTrade",
                              fields: tradeFields,
                              initial: { name: trade.name, sector: trade.sector, code: trade.code ?? "" },
                              prepare: (values) => ({ fields: { ...values, tradeId: trade.id } }),
                              intro: (
                                <>
                                  <Button
                                    label={trade.isActive ? "Switch it off" : "Offer it again"}
                                    variant="secondary"
                                    onPress={() => {
                                      forms.close();
                                      confirmAction(area, {
                                        title: trade.isActive ? `Switch ${trade.name} off?` : `Offer ${trade.name} again?`,
                                        message: trade.isActive ? "It is no longer offered for new levels. Its marks are kept." : "It is offered again.",
                                        confirm: trade.isActive ? "Switch off" : "Offer again",
                                        action: "studies.toggleTrade",
                                        fields: { tradeId: trade.id, active: trade.isActive ? "false" : "true" },
                                        onDone: reload,
                                      });
                                    }}
                                  />
                                  <Button
                                    label="Delete trade"
                                    variant="danger"
                                    onPress={() => {
                                      forms.close();
                                      void beginTypedDelete(area, {
                                        action: "studies.deleteTrade",
                                        fields: { tradeId: trade.id },
                                        nameOf: (confirm) => String(confirm.tradeName ?? confirm.name ?? trade.name),
                                        title: `Delete ${trade.name}?`,
                                        open: forms.open,
                                        success: `${trade.name} deleted.`,
                                        onDone: reload,
                                      });
                                    }}
                                  />
                                </>
                              ),
                              onDone: reload,
                            })
                        : undefined
                    }
                  />
                ))}
                {data.canManage && data.rtbTrades.length > 0 ? (
                  <Section title="Add from the RTB list" sub="RTB's modules for a trade at an RTQF level.">
                    {data.rtbTrades.map((trade) =>
                      trade.levels.map((level) => (
                        <Row key={`${trade.name}-${level}`} title={`${trade.name} · level ${level}`} lines={[trade.sector]} onPress={rtbBusy ? undefined : () => void chooseFromRtb(trade.name, level)} />
                      )),
                    )}
                  </Section>
                ) : null}
              </Section>
            ) : null}

            {w?.isTvet && data.passLines ? (
              <Section
                title="Pass lines"
                sub={
                  data.passLines.source === "default"
                    ? "RTB's pass lines, used until the school sets its own."
                    : data.passLines.source === "earlier"
                      ? "Carried over from last year."
                      : data.passLines.updatedBy
                        ? `Last changed by ${data.passLines.updatedBy}.`
                        : undefined
                }
                action={
                  data.canManage ? (
                    <Button
                      label="Change"
                      variant="secondary"
                      onPress={() =>
                        forms.open({
                          title: "Pass lines",
                          action: "studies.savePassLines",
                          fields: [
                            { name: "complementary", label: "Complementary modules, %", kind: "number" },
                            { name: "general", label: "General modules, %", kind: "number" },
                            { name: "specific", label: "Specific modules, %", kind: "number" },
                          ],
                          initial: {
                            complementary: String(data.passLines!.lines.complementary),
                            general: String(data.passLines!.lines.general),
                            specific: String(data.passLines!.lines.specific),
                          },
                          onDone: reload,
                        })
                      }
                    />
                  ) : undefined
                }
              >
                <Notice tone="info">
                  Complementary {data.passLines.lines.complementary}% · General {data.passLines.lines.general}% · Specific {data.passLines.lines.specific}%
                </Notice>
              </Section>
            ) : null}

            <Downloads area={area} pdf="studies/export?format=pdf" excel="studies/export" />
            <FormModal area={area} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
