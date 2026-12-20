import { Alert } from "react-native";
import { useState } from "react";

import { runAction, SYSTEM } from "../../api/school";
import { fmtDateTime, fmtDay, fmtMoney } from "../../lib/format";
import { Button, Choices } from "../../ui/components";
import { confirmAction, FormModal, kigaliToday, Select, useForms, type FieldSpec, type Values } from "../../ui/forms";
import { Badge, Body, Downloads, Row, Section, Stat, StatGrid, ViewScreen, type Tone } from "../../ui/kit";

type InvoiceLine = { description: string; quantity: number; unitPrice: number };
type Invoice = {
  id: string;
  number: string;
  school: { id: string; name: string };
  term: { id: string; label: string } | null;
  issuedOn: string;
  dueOn: string;
  notes: string | null;
  lines: InvoiceLine[];
  total: number;
  status: string;
  paidOn: string | null;
  paidMarkedBy: string | null;
  updatedBy: string;
};
type Figures = { count: number; total: number };
type Data = {
  options: { schools: { id: string; name: string }[]; termsBySchool: Record<string, { id: string; label: string; isCurrent: boolean }[]> };
  list: { invoices: Invoice[]; outstanding: Figures; overdue: Figures; paid: Figures; anyInvoices: boolean };
  status: string | null;
  schoolId: string | null;
};

const LINES = 5;
const STATUS_TONE: Record<string, Tone> = { PAID: "success", OVERDUE: "danger", ISSUED: "warning" };

/** Invoices to schools: make, change, mark paid, and download, as the website's Invoices page. */
export default function Invoices() {
  const forms = useForms();
  const [status, setStatus] = useState<string>("all");
  const [newSchool, setNewSchool] = useState("");

  return (
    <ViewScreen<Data> area={SYSTEM} view="invoices" query={{ status: status === "all" ? undefined : status }} title="Invoices">
      {(data, reload) => {
        function invoiceForm(invoice: Invoice | null, schoolId: string) {
          const terms = data.options.termsBySchool[schoolId] ?? [];
          const fields: FieldSpec[] = [
            { name: "termId", label: "Term (optional)", kind: "select", options: [{ value: "", label: "No term" }, ...terms.map((t) => ({ value: t.id, label: t.label }))] },
            { name: "issuedOn", label: "Issued on", kind: "date" },
            { name: "dueOn", label: "Due on", kind: "date" },
          ];

          for (let i = 1; i <= LINES; i += 1) {
            fields.push(
              { name: `d${i}`, label: `Line ${i}: what it is for`, kind: "text" },
              { name: `q${i}`, label: `Line ${i}: quantity`, kind: "number" },
              { name: `p${i}`, label: `Line ${i}: unit price, RWF`, kind: "number" },
            );
          }

          fields.push({ name: "notes", label: "Notes", kind: "multiline" });
          const initial: Values = {
            termId: invoice?.term?.id ?? terms.find((t) => t.isCurrent)?.id ?? "",
            issuedOn: invoice?.issuedOn.slice(0, 10) ?? kigaliToday(),
            dueOn: invoice?.dueOn.slice(0, 10) ?? "",
            notes: invoice?.notes ?? "",
          };
          (invoice?.lines ?? []).slice(0, LINES).forEach((line, index) => {
            initial[`d${index + 1}`] = line.description;
            initial[`q${index + 1}`] = String(line.quantity);
            initial[`p${index + 1}`] = String(line.unitPrice);
          });

          forms.open({
            title: invoice ? `Edit ${invoice.number}` : `Invoice for ${data.options.schools.find((s) => s.id === schoolId)?.name ?? "school"}`,
            action: invoice ? "invoices.update" : "invoices.create",
            fields,
            initial,
            intro: invoice && invoice.lines.length > LINES ? <Body muted>This invoice has more than {LINES} lines; change it on the website.</Body> : undefined,
            prepare: (values) => {
              const lines = [];
              for (let i = 1; i <= LINES; i += 1) {
                const description = String(values[`d${i}`] ?? "").trim();
                if (description) lines.push({ description, quantity: String(values[`q${i}`] ?? "1").trim() || "1", unitPrice: String(values[`p${i}`] ?? "").trim() });
              }

              return {
                fields: {
                  schoolId,
                  termId: values.termId as string,
                  issuedOn: values.issuedOn as string,
                  dueOn: values.dueOn as string,
                  notes: values.notes as string,
                  lines: JSON.stringify(lines),
                  ...(invoice ? { invoiceId: invoice.id } : {}),
                },
              };
            },
            onDone: reload,
          });
        }

        async function history(invoice: Invoice) {
          const result = await runAction(SYSTEM, "invoices.history", { args: { invoiceId: invoice.id } });
          const rows = (result.history as { action: string; changedAt: string; changedBy: string; changes: string[]; total: number }[] | undefined) ?? [];
          Alert.alert(`${invoice.number} history`, rows.map((row) => `${fmtDateTime(row.changedAt)} ${row.changedBy}: ${row.action.toLowerCase()}${row.changes.length ? ` (${row.changes.join("; ")})` : ""}, ${fmtMoney(row.total)}`).join("\n\n") || "No changes yet.");
        }

        return (
          <>
            <StatGrid>
              <Stat label="Outstanding" value={fmtMoney(data.list.outstanding.total)} hint={`${data.list.outstanding.count} invoices`} />
              <Stat label="Overdue" value={fmtMoney(data.list.overdue.total)} hint={`${data.list.overdue.count} invoices`} tone={data.list.overdue.count ? "danger" : undefined} />
              <Stat label="Paid" value={fmtMoney(data.list.paid.total)} hint={`${data.list.paid.count} invoices`} />
            </StatGrid>
            <Choices
              options={[
                { value: "all", label: "All" },
                { value: "outstanding", label: "Outstanding" },
                { value: "overdue", label: "Overdue" },
                { value: "paid", label: "Paid" },
              ]}
              value={status}
              onChange={setStatus}
            />
            <Section title="New invoice">
              <Select label="For school" value={newSchool} options={data.options.schools.map((s) => ({ value: s.id, label: s.name }))} onChange={setNewSchool} />
              <Button label="Write the invoice" variant="secondary" disabled={!newSchool} onPress={() => invoiceForm(null, newSchool)} />
            </Section>
            <Section title="Invoices">
              {data.list.invoices.length === 0 ? <Body muted>No invoices here.</Body> : null}
              {data.list.invoices.map((invoice) => (
                <Row
                  key={invoice.id}
                  title={`${invoice.number} · ${fmtMoney(invoice.total)}`}
                  lines={[invoice.school.name, `Issued ${fmtDay(invoice.issuedOn)}, due ${fmtDay(invoice.dueOn)}${invoice.paidOn ? `, paid ${fmtDay(invoice.paidOn)}` : ""}`]}
                  right={<Badge tone={STATUS_TONE[invoice.status] ?? "neutral"}>{invoice.status.charAt(0) + invoice.status.slice(1).toLowerCase()}</Badge>}
                  onPress={() =>
                    Alert.alert(invoice.number, `${invoice.school.name}, ${fmtMoney(invoice.total)}`, [
                      { text: "Close", style: "cancel" },
                      invoice.paidOn
                        ? { text: "Undo paid", onPress: () => confirmAction(SYSTEM, { title: "Mark it unpaid?", message: "It counts as outstanding again.", confirm: "Mark unpaid", action: "invoices.undoPaid", args: { invoiceId: invoice.id }, onDone: reload }) }
                        : {
                            text: "Mark paid",
                            onPress: () =>
                              forms.open({ title: `${invoice.number} paid`, action: "invoices.markPaid", fields: [{ name: "paidOn", label: "Paid on", kind: "date" }], initial: { paidOn: kigaliToday() }, prepare: (values) => ({ fields: { invoiceId: invoice.id, paidOn: values.paidOn as string } }), onDone: reload }),
                          },
                      { text: "Edit", onPress: () => invoiceForm(invoice, invoice.school.id) },
                      { text: "History", onPress: () => void history(invoice) },
                      { text: "Remove", style: "destructive", onPress: () => confirmAction(SYSTEM, { title: `Remove ${invoice.number}?`, message: "The school no longer sees it. Its history is kept.", confirm: "Remove", danger: true, action: "invoices.remove", args: { invoiceId: invoice.id }, onDone: reload }) },
                    ])
                  }
                />
              ))}
            </Section>
            {data.list.invoices.slice(0, 5).map((invoice) => (
              <Downloads key={invoice.id} area={SYSTEM} pdf={`finances/invoices/${invoice.id}/pdf`} label={invoice.number} />
            ))}
            {data.list.anyInvoices ? <Downloads area={SYSTEM} pdf={`finances/invoices/download${status === "all" ? "" : `?status=${status}`}`} label="These invoices" /> : null}
            <FormModal area={SYSTEM} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
