import { fmtDay, fmtMoney, fmtNumber } from "../../lib/format";
import { useFrame } from "../../school/frame";
import { Button, Notice } from "../../ui/components";
import { confirmAction, FormModal, useForms } from "../../ui/forms";
import { Badge, Body, Details, Downloads, Row, Section, Stat, StatGrid, ViewScreen, type Tone } from "../../ui/kit";

type CalTerm = { id: string; name: string; startDate: string; endDate: string; isCurrent: boolean };
type Year = { id: string; name: string; startDate: string; endDate: string; isCurrent: boolean; classCount: number; terms: CalTerm[]; isPast: boolean };
type Invoice = { id: string; number: string; term: string | null; issuedOn: string; dueOn: string; lineCount: number; firstLine: string | null; total: number; status: string; paidOn: string | null };
type Data = {
  calendar: { years: Year[]; next: { ok: true; name: string; terms: CalTerm[] } | { ok: false; error?: string; reason?: string } | null };
  editor: string | null;
  invoices: { invoices: Invoice[]; outstanding: { count: number; total: number }; overdue: { count: number; total: number } };
};

const STATUS_TONE: Record<string, Tone> = { PAID: "success", OVERDUE: "danger", ISSUED: "warning", DRAFT: "neutral" };

/** Settings for administrators and System Monitors: the school's details, its calendar, and its invoices. */
export default function Settings() {
  const { frame, area, reload: reloadFrame } = useFrame();
  const forms = useForms();
  const school = frame?.school;

  return (
    <ViewScreen<Data> area={area} view="settings" title="Settings">
      {(data, reload) => (
        <>
          <Section
            title="School details"
            sub={data.editor ? `Last changed by ${data.editor}` : undefined}
            action={
              school ? (
                <Button
                  label="Edit"
                  variant="secondary"
                  onPress={() =>
                    forms.open({
                      title: "School details",
                      action: "settings.updateProfile",
                      fields: [
                        { name: "name", label: "School name", kind: "text" },
                        { name: "location", label: "Location", kind: "text" },
                        { name: "phone", label: "Phone", kind: "phone" },
                        { name: "email", label: "Email", kind: "email" },
                        { name: "postalAddress", label: "P.O. Box", kind: "text" },
                      ],
                      initial: { name: school.name, location: school.location ?? "", phone: school.phone ?? "", email: school.email ?? "", postalAddress: school.postalAddress ?? "" },
                      success: "Details saved.",
                      onDone: () => {
                        void reload();
                        void reloadFrame();
                      },
                    })
                  }
                />
              ) : undefined
            }
          >
            {school ? (
              <Details
                items={[
                  ["Name", school.name],
                  ["Location", school.location ?? "—"],
                  ["Phone", school.phone ?? "—"],
                  ["Email", school.email ?? "—"],
                  ["P.O. Box", school.postalAddress ?? "—"],
                ]}
              />
            ) : null}
            <Body muted>The school's kind and features are set by Prime School Hub.</Body>
          </Section>

          <Section title="Academic calendar">
            {data.calendar.years.map((year) => (
              <Section key={year.id} title={`${year.name}${year.isCurrent ? " (current)" : ""}`} sub={`${fmtDay(year.startDate)} to ${fmtDay(year.endDate)} · ${fmtNumber(year.classCount)} classes`}>
                {year.terms.map((term) => (
                  <Row
                    key={term.id}
                    muted={year.isPast}
                    title={term.name}
                    lines={[`${fmtDay(term.startDate)} to ${fmtDay(term.endDate)}`]}
                    right={term.isCurrent ? <Badge tone="success">Current</Badge> : undefined}
                    onPress={
                      year.isPast
                        ? undefined
                        : () =>
                            forms.open({
                              title: `${term.name}, ${year.name}`,
                              action: "settings.updateTermDates",
                              args: { termId: term.id },
                              fields: [
                                { name: "startDate", label: "Starts", kind: "date" },
                                { name: "endDate", label: "Ends", kind: "date" },
                              ],
                              initial: { startDate: term.startDate.slice(0, 10), endDate: term.endDate.slice(0, 10) },
                              intro: term.isCurrent ? undefined : (
                                <Button
                                  label="Make this the current term"
                                  variant="secondary"
                                  onPress={() => {
                                    forms.close();
                                    confirmAction(area, {
                                      title: `Make ${term.name} current?`,
                                      message: "New marks, discipline and permissions go to this term from now on.",
                                      confirm: "Make current",
                                      action: "settings.makeTermCurrent",
                                      args: { termId: term.id },
                                      onDone: () => {
                                        void reload();
                                        void reloadFrame();
                                      },
                                    });
                                  }}
                                />
                              ),
                              success: "Term dates saved.",
                              onDone: reload,
                            })
                    }
                  />
                ))}
              </Section>
            ))}
            {data.calendar.next && data.calendar.next.ok ? (
              <Button
                label={`Start ${data.calendar.next.name}`}
                variant="secondary"
                onPress={() => {
                  const next = data.calendar.next as { name: string; terms: CalTerm[] };
                  confirmAction(area, {
                    title: `Start ${next.name}?`,
                    message: `It is added with ${next.terms.map((t) => `${t.name} (${fmtDay(t.startDate)} to ${fmtDay(t.endDate)})`).join(", ")}. Term dates can be changed afterwards.`,
                    confirm: "Start the year",
                    action: "settings.createNextYear",
                    onDone: () => {
                      void reload();
                      void reloadFrame();
                    },
                  });
                }}
              />
            ) : null}
          </Section>

          <Section title="Invoices" sub="What Prime School Hub has billed the school.">
            <StatGrid>
              <Stat label="Outstanding" value={fmtMoney(data.invoices.outstanding.total)} hint={`${data.invoices.outstanding.count} invoices`} />
              <Stat label="Overdue" value={fmtMoney(data.invoices.overdue.total)} hint={`${data.invoices.overdue.count} invoices`} tone={data.invoices.overdue.count ? "danger" : undefined} />
            </StatGrid>
            {data.invoices.invoices.length === 0 ? <Body muted>No invoices yet.</Body> : null}
            {data.invoices.invoices.map((invoice) => (
              <Row
                key={invoice.id}
                title={`${invoice.number} · ${fmtMoney(invoice.total)}`}
                lines={[invoice.firstLine ?? invoice.term ?? "", `Issued ${fmtDay(invoice.issuedOn)}, due ${fmtDay(invoice.dueOn)}${invoice.paidOn ? `, paid ${fmtDay(invoice.paidOn)}` : ""}`]}
                right={<Badge tone={STATUS_TONE[invoice.status] ?? "neutral"}>{invoice.status.charAt(0) + invoice.status.slice(1).toLowerCase()}</Badge>}
              />
            ))}
            {data.invoices.invoices.length > 0 ? (
              <>
                {data.invoices.invoices.slice(0, 5).map((invoice) => (
                  <Downloads key={invoice.id} area={area} pdf={`settings/invoices/${invoice.id}/pdf`} label={invoice.number} />
                ))}
                <Downloads area={area} pdf="settings/invoices/download" label="Every invoice" />
              </>
            ) : null}
          </Section>
          {frame?.isMonitor ? <Notice tone="info">You are a System Monitor; school classification and features are changed from All schools.</Notice> : null}
          <FormModal area={area} config={forms.config} onClose={forms.close} />
        </>
      )}
    </ViewScreen>
  );
}
