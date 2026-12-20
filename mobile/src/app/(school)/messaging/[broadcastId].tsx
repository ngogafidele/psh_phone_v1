import { useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { fmtDateTime, fmtNumber } from "../../../lib/format";
import { smsTone } from "../../../school/discipline";
import { useFrame } from "../../../school/frame";
import { Button, Choices, Notice } from "../../../ui/components";
import { confirmAction, quickAction } from "../../../ui/forms";
import { Badge, Body, Downloads, Panel, Row, Section, ViewScreen } from "../../../ui/kit";

type Recipient = {
  to: string;
  student: { id: string; name: string; studentNumber: string; parent1Name: string | null };
  latest: { id: string; status: string; sentAt: string | null; deliveredAt: string | null; failureReason: string | null };
  attempts: number;
};
type Data = {
  broadcast: { id: string; body: string; createdAt: string; requestedBy: string; recipients: Recipient[]; tally: Record<string, number> };
  canResend: boolean;
  balance: number | null;
  statusLabels: Record<string, string>;
};

const ORDER = ["PENDING", "SENT", "DELIVERED", "FAILED"];

/** One message to many parents, and what became of each text. */
export default function BroadcastScreen() {
  const { broadcastId } = useLocalSearchParams<{ broadcastId: string }>();
  const { area } = useFrame();
  const [status, setStatus] = useState<string>("ALL");

  return (
    <ViewScreen<Data> area={area} view="messaging.broadcast" query={{ broadcastId }} title="Message">
      {(data, reload) => {
        const b = data.broadcast;
        const shown = status === "ALL" ? b.recipients : b.recipients.filter((recipient) => recipient.latest.status === status);
        const failed = b.tally.FAILED ?? 0;

        return (
          <>
            <Panel>
              <Body>{b.body}</Body>
              <Body muted>
                {fmtDateTime(b.createdAt)} · {b.requestedBy} · {fmtNumber(b.recipients.length)} parents
              </Body>
            </Panel>
            {data.canResend && failed > 0 && (b.tally.PENDING ?? 0) === 0 ? (
              <>
                <Notice tone="warning">
                  {fmtNumber(failed)} failed.{data.balance !== null ? ` ${fmtNumber(data.balance)} SMS left in the wallet.` : ""}
                </Notice>
                <Button
                  label={`Send the ${fmtNumber(failed)} failed again`}
                  onPress={() =>
                    confirmAction(area, {
                      title: "Send the failed texts again?",
                      message: "Each uses SMS from the wallet.",
                      confirm: "Send again",
                      action: "messaging.retry",
                      args: { broadcastId: b.id },
                      onDone: reload,
                    })
                  }
                />
              </>
            ) : null}
            <Choices
              options={[
                { value: "ALL", label: `All ${b.recipients.length}` },
                ...ORDER.filter((key) => (b.tally[key] ?? 0) > 0).map((key) => ({ value: key, label: `${data.statusLabels[key] ?? key} ${b.tally[key]}` })),
              ]}
              value={status}
              onChange={setStatus}
            />
            <Section title="Parents">
              {shown.map((recipient) => (
                <Row
                  key={recipient.to}
                  title={recipient.student.name}
                  lines={[
                    `${recipient.student.parent1Name ?? "Parent 1"} · ${recipient.to}`,
                    recipient.latest.deliveredAt ? `Delivered ${fmtDateTime(recipient.latest.deliveredAt)}` : recipient.latest.sentAt ? `Sent ${fmtDateTime(recipient.latest.sentAt)}` : null,
                    recipient.latest.failureReason,
                    recipient.attempts > 1 ? `${recipient.attempts} tries` : null,
                  ]}
                  right={
                    recipient.latest.status === "SENT" ? (
                      <Button label="Check" variant="secondary" onPress={() => quickAction(area, "messaging.checkDelivery", { args: { smsMessageId: recipient.latest.id } }, "Checked.").then(reload)} />
                    ) : (
                      <Badge tone={smsTone(recipient.latest.status)}>{data.statusLabels[recipient.latest.status] ?? recipient.latest.status}</Badge>
                    )
                  }
                />
              ))}
            </Section>
            <Downloads area={area} pdf={`messaging/${b.id}/export?format=pdf`} excel={`messaging/${b.id}/export`} />
          </>
        );
      }}
    </ViewScreen>
  );
}
