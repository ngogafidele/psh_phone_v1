import { SYSTEM } from "../../api/school";
import { fmtDay, fmtMoney } from "../../lib/format";
import { categoryLabel, currentPeriodSlug, FINANCE_CATEGORIES, periodSlug, schoolChoice } from "../../school/finance";
import { Button } from "../../ui/components";
import { confirmAction, FormModal, useForms, type FieldSpec } from "../../ui/forms";
import { Badge, Body, Row, Section, Stat, StatGrid, ViewScreen } from "../../ui/kit";

type Cost = { id: string; name: string; amount: number; frequency: "ONE_TIME" | "MONTHLY" | "YEARLY"; category: string; startDate: string; endDate: string | null; notes: string | null; updatedBy: string };
type Revenue = { id: string; amount: number; receivedOn: string; description: string; category: string; school: { id: string; name: string } | null; updatedBy: string };
type YearFigures = { startYear: number; label: string; periods: { key: number; label: string; part: 1 | 2 | 3; cost: number; revenue: number; net: number; isCurrent: boolean }[]; cost: number; revenue: number; net: number };
type Data = {
  overview: { summary: { years: YearFigures[]; cost: number; revenue: number; net: number }; costs: Cost[]; revenue: Revenue[] };
  schools: { id: string; name: string }[];
};

const FREQUENCY = [
  { value: "ONE_TIME", label: "Once" },
  { value: "MONTHLY", label: "Every month" },
  { value: "YEARLY", label: "Every year" },
];

/** Prime School Hub's own costs and revenue, by year and period, with the budgets. */
export default function Finances() {
  const forms = useForms();

  return (
    <ViewScreen<Data> area={SYSTEM} view="finances" title="Finances">
      {(data, reload) => {
        const costFields: FieldSpec[] = [
          { name: "name", label: "Name", kind: "text" },
          { name: "amount", label: "Amount, RWF", kind: "number" },
          { name: "frequency", label: "How often", kind: "select", options: FREQUENCY },
          { name: "category", label: "For", kind: "select", options: FINANCE_CATEGORIES },
          { name: "startDate", label: "From", kind: "date" },
          { name: "endDate", label: "Until (optional)", kind: "date" },
          { name: "notes", label: "Notes", kind: "multiline" },
        ];
        const revenueFields: FieldSpec[] = [
          { name: "amount", label: "Amount, RWF", kind: "number" },
          { name: "category", label: "For", kind: "select", options: FINANCE_CATEGORIES },
          { name: "receivedOn", label: "Received on", kind: "date" },
          { name: "description", label: "Description", kind: "text" },
          schoolChoice(data.schools),
        ];
        const { summary } = data.overview;

        return (
          <>
            <StatGrid>
              <Stat label="Revenue" value={fmtMoney(summary.revenue)} />
              <Stat label="Costs" value={fmtMoney(summary.cost)} />
              <Stat label="Net" value={fmtMoney(summary.net)} tone={summary.net < 0 ? "danger" : "success"} />
            </StatGrid>

            <Section title="Budgets" sub="Plan and compare each four-month period.">
              <Row title="This period's budget" href={`/system/budget/${currentPeriodSlug()}`} />
            </Section>

            {summary.years.map((year) => (
              <Section key={year.startYear} title={year.label} sub={`Revenue ${fmtMoney(year.revenue)} · costs ${fmtMoney(year.cost)} · net ${fmtMoney(year.net)}`}>
                {year.periods.map((period) => (
                  <Row
                    key={period.key}
                    title={period.label}
                    lines={[`Revenue ${fmtMoney(period.revenue)} · costs ${fmtMoney(period.cost)}`]}
                    right={period.isCurrent ? <Badge tone="info">Now</Badge> : undefined}
                    href={`/system/budget/${periodSlug(year.startYear, period.part)}`}
                  />
                ))}
              </Section>
            ))}

            <Section
              title="Costs"
              action={<Button label="Add cost" variant="secondary" onPress={() => forms.open({ title: "Add cost", action: "finance.createCost", fields: costFields, initial: { frequency: "MONTHLY", category: "HOSTING" }, onDone: reload })} />}
            >
              {data.overview.costs.length === 0 ? <Body muted>No costs yet.</Body> : null}
              {data.overview.costs.map((cost) => (
                <Row
                  key={cost.id}
                  title={`${cost.name} · ${fmtMoney(cost.amount)}`}
                  lines={[`${FREQUENCY.find((f) => f.value === cost.frequency)?.label} · ${categoryLabel(cost.category)}`, `From ${fmtDay(cost.startDate)}${cost.endDate ? ` to ${fmtDay(cost.endDate)}` : ""} · ${cost.updatedBy}`]}
                  onPress={() =>
                    forms.open({
                      title: `Edit ${cost.name}`,
                      action: "finance.updateCost",
                      fields: costFields,
                      initial: { name: cost.name, amount: String(cost.amount), frequency: cost.frequency, category: cost.category, startDate: cost.startDate.slice(0, 10), endDate: cost.endDate?.slice(0, 10) ?? "", notes: cost.notes ?? "" },
                      prepare: (values) => ({ fields: { ...values, costId: cost.id } }),
                      intro: (
                        <Button
                          label="Remove this cost"
                          variant="danger"
                          onPress={() => {
                            forms.close();
                            confirmAction(SYSTEM, { title: `Remove ${cost.name}?`, message: "It leaves the figures. The change is kept in the history.", confirm: "Remove", danger: true, action: "finance.removeCost", args: { costId: cost.id }, onDone: reload });
                          }}
                        />
                      ),
                      onDone: reload,
                    })
                  }
                />
              ))}
            </Section>

            <Section
              title="Revenue"
              action={<Button label="Add revenue" variant="secondary" onPress={() => forms.open({ title: "Add revenue", action: "finance.createRevenue", fields: revenueFields, initial: { category: "SUBSCRIPTIONS", schoolId: "" }, onDone: reload })} />}
            >
              {data.overview.revenue.length === 0 ? <Body muted>No revenue yet.</Body> : null}
              {data.overview.revenue.map((entry) => (
                <Row
                  key={entry.id}
                  title={`${entry.description} · ${fmtMoney(entry.amount)}`}
                  lines={[`${fmtDay(entry.receivedOn)} · ${categoryLabel(entry.category)}${entry.school ? ` · ${entry.school.name}` : ""}`]}
                  onPress={() =>
                    forms.open({
                      title: "Edit revenue",
                      action: "finance.updateRevenue",
                      fields: revenueFields,
                      initial: { amount: String(entry.amount), category: entry.category, receivedOn: entry.receivedOn.slice(0, 10), description: entry.description, schoolId: entry.school?.id ?? "" },
                      prepare: (values) => ({ fields: { ...values, revenueId: entry.id } }),
                      intro: (
                        <Button
                          label="Remove this revenue"
                          variant="danger"
                          onPress={() => {
                            forms.close();
                            confirmAction(SYSTEM, { title: "Remove this revenue?", message: "It leaves the figures.", confirm: "Remove", danger: true, action: "finance.removeRevenue", args: { revenueId: entry.id }, onDone: reload });
                          }}
                        />
                      ),
                      onDone: reload,
                    })
                  }
                />
              ))}
            </Section>
            <FormModal area={SYSTEM} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
