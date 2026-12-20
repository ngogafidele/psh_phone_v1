import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { fmtNumber } from "../../../lib/format";
import { formatKigali } from "../../../lib/time";
import { showTexts, SMS_LABEL, smsTone, withTextEditor } from "../../../school/discipline";
import { useFrame } from "../../../school/frame";
import { Button, Choices } from "../../../ui/components";
import { confirmAction, FormModal, quickAction, useForms } from "../../../ui/forms";
import { Badge, Downloads, Empty, Inline, Pager, Panel, Row, ViewScreen } from "../../../ui/kit";

type PermissionRow = {
  id: string;
  destination: string;
  reason: string;
  departsAt: string;
  returnsBy: string;
  returnedAt: string | null;
  createdAt: string;
  status: "upcoming" | "out" | "overdue" | "returned";
  student: { id: string; studentNumber: string; name: string; parent1Phone: string | null };
  grantedBy: { name: string };
  returnRecordedBy: { name: string } | null;
  guardianNotice: { id: string; status: string } | null;
};
type Data = {
  permissions: PermissionRow[];
  total: number;
  page: number;
  pageCount: number;
  summary: { all: number; upcoming: number; out: number; overdue: number; returned: number };
  smsBalance: number | null;
  canText: boolean;
  canResend: boolean;
  canEditSms: boolean;
  statusLabels: Record<string, string>;
};

const TONE = { upcoming: "info", out: "warning", overdue: "danger", returned: "success" } as const;

/** Permissions to leave: the gate list with every control the website's page has. */
export default function Permissions() {
  const params = useLocalSearchParams<{ status?: string }>();
  const { area } = useFrame();
  const forms = useForms();
  const [status, setStatus] = useState<string>(params.status ?? "all");
  const [page, setPage] = useState(1);

  return (
    <ViewScreen<Data> area={area} view="permissions.list" query={{ status: status === "all" ? undefined : status, page }} title="Permissions to leave">
      {(data, reload) => (
        <>
          <Button label="Grant a permission" onPress={() => router.push("/students?then=permission")} />
          <Choices
            options={[
              { value: "all", label: `All ${fmtNumber(data.summary.all)}` },
              ...(["out", "overdue", "upcoming", "returned"] as const).map((key) => ({ value: key, label: `${data.statusLabels[key] ?? key} ${fmtNumber(data.summary[key])}` })),
            ]}
            value={status}
            onChange={(next) => {
              setStatus(next);
              setPage(1);
            }}
          />
          {data.permissions.length === 0 ? (
            <Empty title={status === "all" ? "No permissions yet" : `None ${(data.statusLabels[status] ?? status).toLowerCase()} right now`} />
          ) : (
            data.permissions.map((row) => {
              const notice = row.guardianNotice;
              const offerText = data.canText && (notice === null || notice.status === "FAILED") && (data.canResend || notice === null);

              return (
                <Panel key={row.id}>
                  <Row
                    title={row.student.name}
                    lines={[
                      `${row.destination} · ${row.reason}`,
                      `Leaves ${formatKigali(row.departsAt)} · back by ${formatKigali(row.returnsBy)}`,
                      row.returnedAt ? `Returned ${formatKigali(row.returnedAt)}${row.returnRecordedBy ? `, recorded by ${row.returnRecordedBy.name}` : ""}` : null,
                      `Granted by ${row.grantedBy.name}`,
                    ]}
                    right={<Badge tone={TONE[row.status]}>{data.statusLabels[row.status] ?? row.status}</Badge>}
                    href={`/students/profile/${row.student.id}`}
                  />
                  <Inline>
                    {row.status === "out" || row.status === "overdue" ? (
                      <Button
                        label="Mark returned"
                        onPress={() =>
                          confirmAction(area, {
                            title: `Confirm ${row.student.name} is back?`,
                            message: "The time now and your name are recorded.",
                            confirm: "They are back",
                            action: "permissions.markReturned",
                            fields: { permissionId: row.id },
                            success: `${row.student.name} is marked as returned.`,
                            onDone: reload,
                          })
                        }
                      />
                    ) : null}
                    {notice ? <Badge tone={smsTone(notice.status)}>{`Parent SMS ${SMS_LABEL[notice.status] ?? notice.status}`}</Badge> : null}
                    {notice && data.canText && notice.status === "SENT" ? (
                      <Button label="Check delivery" variant="secondary" onPress={() => quickAction(area, "messaging.checkDelivery", { args: { smsMessageId: notice.id } }, "Checked.").then(reload)} />
                    ) : null}
                    {offerText ? (
                      <Button
                        label={notice ? "Text again" : "Text Parent 1"}
                        variant="secondary"
                        onPress={() =>
                          data.canEditSms
                            ? withTextEditor(area, forms.open, {
                                preview: { action: "notices.previewPermissionText", args: { permissionId: row.id } },
                                title: `Text ${row.student.name}'s Parent 1`,
                                action: "permissions.textParent",
                                fields: { permissionId: row.id },
                                submitLabel: "Send",
                                success: "Text sent.",
                                onDone: reload,
                              })
                            : confirmAction(area, {
                                title: `Text ${row.student.name}'s Parent 1?`,
                                message: "It uses SMS from the school's wallet.",
                                confirm: "Send",
                                action: "permissions.textParent",
                                fields: { permissionId: row.id },
                                success: "Text sent.",
                                onDone: reload,
                              })
                        }
                      />
                    ) : null}
                    {notice && data.canEditSms ? <Button label="See the texts" variant="secondary" onPress={() => showTexts(area, { permissionId: row.id })} /> : null}
                  </Inline>
                  <Downloads area={area} label="Slip" pdf={`permissions/${row.id}/slip`} />
                </Panel>
              );
            })
          )}
          <Pager page={data.page} pageCount={data.pageCount} onPage={setPage} />
          <Downloads
            area={area}
            pdf={`permissions/export?format=pdf${status === "all" ? "" : `&status=${status}`}`}
            excel={`permissions/export${status === "all" ? "" : `?status=${status}`}`}
          />
          <FormModal area={area} config={forms.config} onClose={forms.close} />
        </>
      )}
    </ViewScreen>
  );
}
