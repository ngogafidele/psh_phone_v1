import { Text, View } from "react-native";

import { Choices } from "../ui/components";
import { Body, Section, Stat, StatGrid } from "../ui/kit";
import { colors, space } from "../ui/theme";

export type Term = { id: string; name: string; startDate: string; endDate: string; isCurrent: boolean };
export type MarksClass = { id: string; name: string; level: string; tradeId: string | null; tradeName: string | null; academicYearId: string; academicYearName: string };

/**
 * Which term a studies page shows, as the website's term tabs; `extra` adds
 * choices like the whole year. Hidden when there is only one choice.
 */
export function TermChoice({
  terms,
  value,
  onChange,
  extra = [],
}: {
  terms: Term[];
  value: string | null;
  onChange: (value: string) => void;
  extra?: { value: string; label: string }[];
}) {
  const options = [...terms.map((term) => ({ value: term.id, label: term.name })), ...extra];

  if (options.length < 2) return null;

  return <Choices options={options} value={value} onChange={onChange} />;
}

/** "12.5" rather than "12.500", "" for nothing. */
export function mark(value: number | null | undefined, digits = 1) {
  if (value === null || value === undefined) return "";

  return String(Math.round(value * 10 ** digits) / 10 ** digits);
}

export type MarksAnalysis = {
  stats: { label: string; value: string; hint: string | null }[];
  charts: {
    id: string;
    title: string;
    description: string;
    scale: "count" | "percent";
    item: string;
    valueLabel: string;
    bars: { label: string; value: number; tone: "above" | "below" | "mixed" | "plain"; detail: string }[];
    line: number | null;
  }[];
  note: string | null;
  passLine: number;
};

const BAR_COLOUR = { above: colors.success, below: colors.danger, mixed: colors.warning, plain: colors.muted };

/** The website's analysis tiles and charts, drawn as plain bars. */
export function Analysis({ analysis }: { analysis: MarksAnalysis }) {
  return (
    <Section title="Analysis" sub={`Pass line ${analysis.passLine}%`}>
      <StatGrid>
        {analysis.stats.map((stat) => (
          <Stat key={stat.label} label={stat.label} value={stat.value} hint={stat.hint ?? undefined} />
        ))}
      </StatGrid>
      {analysis.note ? <Body muted>{analysis.note}</Body> : null}
      {analysis.charts.map((chart) => {
        const top = chart.scale === "percent" ? 100 : Math.max(1, ...chart.bars.map((bar) => bar.value));

        return (
          <View key={chart.id} style={{ gap: space.xs, marginTop: space.sm }}>
            <Text style={{ fontWeight: "600", color: colors.text }}>{chart.title}</Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>{chart.description}</Text>
            {chart.bars.map((bar) => (
              <View key={bar.label} style={{ gap: 2 }}>
                <Text style={{ fontSize: 13, color: colors.text }}>
                  {bar.label}: {chart.scale === "percent" ? `${mark(bar.value)}%` : mark(bar.value)} · {bar.detail}
                </Text>
                <View style={{ height: 8, backgroundColor: colors.border, borderRadius: 4 }}>
                  <View style={{ height: 8, borderRadius: 4, width: `${Math.max(2, (bar.value / top) * 100)}%`, backgroundColor: BAR_COLOUR[bar.tone] }} />
                </View>
              </View>
            ))}
          </View>
        );
      })}
    </Section>
  );
}
