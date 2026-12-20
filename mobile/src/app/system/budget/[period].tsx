import { router, useLocalSearchParams } from "expo-router";

import { SYSTEM } from "../../../api/school";
import { fmtDateTime, fmtMoney } from "../../../lib/format";
import { categoryLabel, FINANCE_CATEGORIES, schoolChoice } from "../../../school/finance";
import { Button } from "../../../ui/components";
import { confirmAction, FormModal, useForms, type FieldSpec } from "../../../ui/forms";
import { Badge, Downloads, Row, Section, Stat, StatGrid, ViewScreen } from "../../../ui/kit";

type Line = { id: string; category: string; description: string | null; amount: number; school: { id: string; name: string } | null; updatedBy: string };
type Comparison = { rows: { category: string; label: string; budgeted: number; actual: number; remaining: number; percent: number | null; lines: Line[] }[]; budgeted: number; actual: number; remaining: number; percent: number | null };
type Data = {
  view: {
    label: string;
    slug: string;
    timing: "future" | "current" | "past";
    previous: { slug: string; label: string } | null;
    next: { slug: string; label: string } | null;
    copySource: { slug: string; label: string; lines: number; cost: number; revenue: number } | null;
    costs: Comparison;
    revenue: Comparison;
    history: { id: string; action: string; kind: string; category: string; amount?: number; changedBy?: string; changedAt?: string }[];
  };
  schools: { id: string; name: string }[];
};

/** One budget period: what was planned for each cost and revenue category, against what happened. */
export default function Budget() {
  const { period } = useLocalSearchParams<{ period: string }>();
  const forms = useForms();

  return (
    <ViewScreen<Data> area={SYSTEM} view="budget" query={{ period }} title={(data) => `Budget ${data.view.label}`}>
      {(data, reload) => {
        const { view } = data;
        const lineFields = (kind: "COST" | "REVENUE"): FieldSpec[] => [
          { name: "category", label: "For", kind: "select", options: FINANCE_CATEGORIES },
          { name: "amount", label: "Amount, RWF", kind: "number" },
          { name: "description", label: "Description (optional)", kind: "text" },
          ...(kind === "REVENUE" ? [schoolChoice(data.schools, "Expected from (optional)")] : []),
        ];

        function block(kind: "COST" | "REVENUE", comparison: Comparison) {
          return (
            <Section
              title={kind === "COST" ? "Costs" : "Revenue"}
              sub={`Budgeted ${fmtMoney(comparison.budgeted)} · actual ${fmtMoney(comparison.actual)}${comparison.percent !== null ? ` (${comparison.percent}%)` : ""}`}
              action={
                <Button
                  label="Add line"
                  variant="secondary"
                  onPress={() => forms.open({ title: `Add ${kind === "COST" ? "cost" : "revenue"} line`, action: "budget.createLine", fields: lineFields(kind), initial: { category: "HOSTING", schoolId: "" }, prepare: (values) => ({ fields: { ...values, period: view.slug, kind } }), onDone: reload })}
                />
              }
            >
              {comparison.rows.map((row) => (
                <Section key={row.category} title={row.label} sub={`Budgeted ${fmtMoney(row.budgeted)} · actual ${fmtMoney(row.actual)} · left ${fmtMoney(row.remaining)}`}>
                  {row.lines.map((line) => (
                    <Row
                      key={line.id}
                      title={`${line.description ?? categoryLabel(line.category)} · ${fmtMoney(line.amount)}`}
                      lines={[line.school ? line.school.name : null, line.updatedBy]}
                      onPress={() =>
                        forms.open({
                          title: "Edit budget line",
                          action: "budget.updateLine",
                          fields: lineFields(kind),
                          initial: { category: line.category, amount: String(line.amount), description: line.description ?? "", schoolId: line.school?.id ?? "" },
                          prepare: (values) => ({ fields: { ...values, lineId: line.id } }),
                          intro: (
                            <Button
                              label="Remove this line"
                              variant="danger"
                              onPress={() => {
                                forms.close();
                                confirmAction(SYSTEM, { title: "Remove this line?", message: "It leaves the budget.", confirm: "Remove", danger: true, action: "budget.removeLine", args: { lineId: line.id }, onDone: reload });
                              }}
                            />
                          ),
                          onDone: reload,
                        })
                      }
                    />
                  ))}
                </Section>
              ))}
            </Section>
          );
        }

        return (
          <>
            <Badge tone={view.timing === "current" ? "info" : "neutral"}>{view.timing === "current" ? "Now" : view.timing === "future" ? "Coming" : "Past"}</Badge>
            <StatGrid>
              <Stat label="Costs budgeted" value={fmtMoney(view.costs.budgeted)} hint={`Actual ${fmtMoney(view.costs.actual)}`} />
              <Stat label="Revenue budgeted" value={fmtMoney(view.revenue.budgeted)} hint={`Actual ${fmtMoney(view.revenue.actual)}`} />
            </StatGrid>
            {view.previous ? <Button label={`‹ ${view.previous.label}`} variant="secondary" onPress={() => router.replace(`/system/budget/${view.previous!.slug}`)} /> : null}
            {view.next ? <Button label={`${view.next.label} ›`} variant="secondary" onPress={() => router.replace(`/system/budget/${view.next!.slug}`)} /> : null}
            {view.copySource && view.costs.budgeted === 0 && view.revenue.budgeted === 0 ? (
              <Button
                label={`Copy ${view.copySource.label}'s ${view.copySource.lines} lines`}
                variant="secondary"
                onPress={() =>
                  confirmAction(SYSTEM, {
                    title: `Copy ${view.copySource!.label}'s budget?`,
                    message: `Costs ${fmtMoney(view.copySource!.cost)}, revenue ${fmtMoney(view.copySource!.revenue)}. You can change the lines afterwards.`,
                    confirm: "Copy",
                    action: "budget.copy",
                    fields: { period: view.slug, source: view.copySource!.slug, lines: String(view.copySource!.lines) },
                    onDone: reload,
                  })
                }
              />
            ) : null}
            {block("COST", view.costs)}
            {block("REVENUE", view.revenue)}
            {view.history.length > 0 ? (
              <Section title="Changes">
                {view.history.slice(0, 20).map((change) => (
                  <Row key={change.id} muted title={`${change.action.toLowerCase()} ${change.kind === "COST" ? "cost" : "revenue"}: ${categoryLabel(change.category)}`} lines={[change.changedBy ? `${change.changedBy}${change.changedAt ? `, ${fmtDateTime(change.changedAt)}` : ""}` : null]} />
                ))}
              </Section>
            ) : null}
            <Downloads area={SYSTEM} pdf={`finances/budgets/${view.slug}/export?format=pdf`} excel={`finances/budgets/${view.slug}/export`} label="This budget" />
            <FormModal area={SYSTEM} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
