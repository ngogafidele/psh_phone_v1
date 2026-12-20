import { router } from "expo-router";

import { fmtDate, fmtDateTime, fmtNumber } from "../../../lib/format";
import { SMS_LABEL } from "../../../school/discipline";
import { useFrame } from "../../../school/frame";
import { Button, Notice } from "../../../ui/components";
import { confirmAction, FormModal, quickAction, useForms } from "../../../ui/forms";
import { Badge, Body, Downloads, Empty, Inline, Row, Section, Stat, StatGrid, ViewScreen } from "../../../ui/kit";

type Tally = Record<string, number>;
type Data = {
  overview: { broadcasts: number; tally: Tally; failedLastWeek: number };
  broadcasts: { id: string; body: string; createdAt: string; requestedBy: { name: string }; recipients: number; tally: Tally }[];
  historyLimit: number;
  wallet: {
    granted: number;
    used: number;
    balance: number;
    pending: { id: string; requestedQuantity: number; createdAt: string } | null;
    requests: {
      id: string;
      requestedQuantity: number;
      note: string | null;
      status: string;
      isAllocation: boolean;
      approvedQuantity: number | null;
      decisionNote: string | null;
      createdAt: string;
      requestedBy: { name: string } | null;
      decidedBy: { name: string } | null;
    }[];
  };
  failed: { notices: { id: string; toPhone: string; failureReason: string | null; createdAt: string; record: { id: string; occurredAt: string; violation: string; student: { id: string; name: string; studentNumber: string } } }[]; total: number } | null;
  stillSent: number;
  checkAllRun: { total: number; done: number; delivered: number; failed: number; finishedAt: string | null } | null;
  checkAllLimit: number;
  canResend: boolean;
};

function requestLabel(request: Data["wallet"]["requests"][number]) {
  if (request.isAllocation) return request.approvedQuantity !== null && request.approvedQuantity < 0 ? "Reduced" : "Allocated";

  return request.status === "PENDING" ? "Waiting" : request.status === "APPROVED" ? "Approved" : request.status === "REJECTED" ? "Refused" : request.status;
}

/** Messaging (administrators): the wallet, what was sent and what failed. */
export default function MessagingHome() {
  const { frame, area } = useFrame();
  const forms = useForms();
  const w = frame?.wording;

  return (
    <ViewScreen<Data> area={area} view="messaging.overview" title="Messaging">
      {(data, reload) => (
        <>
          <Body muted>SMS to the parents you choose, by {w?.class ?? "class"} or one family at a time, and whether each one arrived.</Body>
          <Button label="New message" onPress={() => router.push("/messaging/new")} />

          <Section title="SMS wallet">
            <StatGrid>
              <Stat label="Left" value={fmtNumber(data.wallet.balance)} tone={data.wallet.balance <= 0 ? "danger" : "info"} />
              <Stat label="Used" value={fmtNumber(data.wallet.used)} hint={`of ${fmtNumber(data.wallet.granted)} granted`} />
            </StatGrid>
            {data.wallet.pending ? (
              <Notice tone="info">
                A request for {fmtNumber(data.wallet.pending.requestedQuantity)} SMS, made {fmtDate(data.wallet.pending.createdAt)}, is waiting for Prime Systems Hub.
              </Notice>
            ) : (
              <Button
                label="Ask for more SMS"
                variant="secondary"
                onPress={() =>
                  forms.open({
                    title: "Ask for more SMS",
                    action: "messaging.requestCredit",
                    fields: [
                      { name: "quantity", label: "How many SMS", kind: "number" },
                      { name: "note", label: "Note", kind: "multiline" },
                    ],
                    success: "Request sent to Prime Systems Hub.",
                    onDone: reload,
                  })
                }
              />
            )}
            {data.wallet.requests.map((request) => (
              <Row
                key={request.id}
                title={`${requestLabel(request)} · ${fmtNumber(request.approvedQuantity ?? request.requestedQuantity)} SMS`}
                lines={[
                  `${fmtDate(request.createdAt)}${request.requestedBy ? ` · ${request.requestedBy.name}` : ""}`,
                  request.note,
                  request.decisionNote ? `${request.decidedBy?.name ?? "Prime Systems Hub"}: ${request.decisionNote}` : null,
                ]}
              />
            ))}
          </Section>

          <StatGrid>
            <Stat label="Messages sent" value={fmtNumber(data.overview.broadcasts)} />
            <Stat label="Delivered" value={fmtNumber(data.overview.tally.DELIVERED ?? 0)} tone="success" />
            <Stat label="Waiting for a report" value={fmtNumber(data.overview.tally.SENT ?? 0)} />
            <Stat label="Failed this week" value={fmtNumber(data.overview.failedLastWeek)} tone={data.overview.failedLastWeek > 0 ? "danger" : undefined} />
          </StatGrid>

          {data.stillSent > 0 || data.checkAllRun ? (
            <Section title="Check deliveries" sub={`Asks the SMS provider what became of texts still marked Sent, ${data.checkAllLimit} at a press.`}>
              {data.checkAllRun ? (
                <Body muted>
                  Last check: {fmtNumber(data.checkAllRun.done)} of {fmtNumber(data.checkAllRun.total)} checked, {fmtNumber(data.checkAllRun.delivered)} delivered, {fmtNumber(data.checkAllRun.failed)} failed
                  {data.checkAllRun.finishedAt ? `, finished ${fmtDateTime(data.checkAllRun.finishedAt)}` : ", still running"}.
                </Body>
              ) : null}
              {data.stillSent > 0 ? (
                <Button label={`Check ${fmtNumber(Math.min(data.stillSent, data.checkAllLimit))} now`} variant="secondary" onPress={() => quickAction(area, "messaging.checkAll", {}, "Checking started.").then(reload)} />
              ) : null}
            </Section>
          ) : null}

          <Section title="Sent messages" sub={`The last ${data.historyLimit}.`}>
            {data.broadcasts.length === 0 ? (
              <Empty title="No messages yet">Write the first one with New message.</Empty>
            ) : (
              data.broadcasts.map((broadcast) => (
                <Row
                  key={broadcast.id}
                  title={broadcast.body.length > 80 ? `${broadcast.body.slice(0, 80)}…` : broadcast.body}
                  lines={[
                    `${fmtDateTime(broadcast.createdAt)} · ${broadcast.requestedBy.name}`,
                    `${fmtNumber(broadcast.recipients)} parents · ${fmtNumber(broadcast.tally.DELIVERED ?? 0)} delivered${(broadcast.tally.FAILED ?? 0) > 0 ? ` · ${fmtNumber(broadcast.tally.FAILED ?? 0)} failed` : ""}`,
                  ]}
                  href={`/messaging/${broadcast.id}`}
                />
              ))
            )}
          </Section>

          {data.failed ? (
            <Section
              title="Discipline texts that failed"
              sub={data.failed.total > 0 ? `${fmtNumber(data.failed.total)} in the last 7 days.` : "None in the last 7 days."}
              action={
                data.failed.notices.length > 0 && data.canResend ? (
                  <Button
                    label="Send all again"
                    variant="secondary"
                    onPress={() =>
                      confirmAction(area, {
                        title: `Send ${fmtNumber(data.failed!.notices.length)} texts again?`,
                        message: "Each uses one SMS or more from the wallet.",
                        confirm: "Send again",
                        action: "discipline.resendFailedNotices",
                        onDone: reload,
                      })
                    }
                  />
                ) : undefined
              }
            >
              {data.failed.notices.map((notice) => (
                <Row
                  key={notice.id}
                  title={notice.record.student.name}
                  lines={[`${notice.record.violation} on ${fmtDate(notice.record.occurredAt)} · to ${notice.toPhone}`, notice.failureReason]}
                  right={<Badge tone="danger">{SMS_LABEL.FAILED!}</Badge>}
                  href={`/discipline/student/${notice.record.student.id}`}
                />
              ))}
            </Section>
          ) : null}

          <Inline>
            <Downloads area={area} pdf="messaging/export?format=pdf" excel="messaging/export" />
          </Inline>
          <FormModal area={area} config={forms.config} onClose={forms.close} />
        </>
      )}
    </ViewScreen>
  );
}
