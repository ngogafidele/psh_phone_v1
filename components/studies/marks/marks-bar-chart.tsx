"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Card } from "@/components/ui/card";
import type { AnalysisBar, AnalysisChart, BarTone } from "@/lib/marks-analysis";

/**
 * One chart of a marks analysis (2026-12-16): bars toned against the pass
 * line, with a dashed line across a percentage chart. The figures come worked
 * out from the server (`lib/marks-analysis.ts`); this only draws them.
 *
 * Colour is never alone: the key names each tone, every bar has a tooltip,
 * and a table with the same figures is there for screen readers.
 */

// Graphics take the mid-tone tokens; text stays in the text inks.
const FILL: Record<BarTone, string> = {
  above: "var(--chart-1)",
  below: "var(--warning)",
  mixed: "#94a3b8",
  plain: "var(--border)",
};

const KEY: Record<Exclude<BarTone, "plain">, string> = {
  above: "At or above the pass line",
  below: "Below the pass line",
  mixed: "Holds the pass line",
};

export function MarksBarChart({ chart }: { chart: AnalysisChart }) {
  const percent = chart.scale === "percent";
  const tones = (Object.keys(KEY) as (keyof typeof KEY)[]).filter((tone) =>
    chart.bars.some((bar) => bar.tone === tone && (percent || bar.value > 0)),
  );
  const headingId = `chart-${chart.id}`;
  const rows = chart.layout === "rows";
  // Rows grow with the list, so every name keeps a line of its own.
  const height = rows ? Math.max(chart.bars.length * 30 + 40, 120) : 224;

  const tick = { fontSize: 11, fill: "var(--muted-foreground)" };
  const labelAxis = { tickLine: false, axisLine: { stroke: "var(--border)" }, tick };
  const valueAxis = {
    allowDecimals: false,
    // A count axis keeps Recharts' own [0, auto].
    domain: percent ? [0, 100] : undefined,
    ticks: percent ? [0, 25, 50, 75, 100] : undefined,
    tickFormatter: (value: number) => (percent ? `${value}%` : String(value)),
    tickLine: false,
    axisLine: false,
    tick,
  } as const;

  return (
    <Card className="gap-3 px-4" role="group" aria-labelledby={headingId}>
      <div className="space-y-1">
        <h3 id={headingId} className="text-sm font-semibold">
          {chart.title}
        </h3>
        <p className="text-xs text-muted-foreground">{chart.description}</p>
      </div>

      <div className="w-full" style={{ height }} aria-hidden>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height }}>
          <BarChart
            data={chart.bars}
            layout={rows ? "vertical" : "horizontal"}
            margin={rows ? { top: 16, right: 16, bottom: 0, left: 0 } : { top: 8, right: 8, bottom: 0, left: -16 }}
            barCategoryGap={rows ? 4 : 2}
          >
            <CartesianGrid vertical={rows} horizontal={!rows} stroke="var(--border)" />
            {rows ? (
              <>
                <XAxis type="number" {...valueAxis} />
                <YAxis type="category" dataKey="label" width={128} interval={0} {...labelAxis} />
              </>
            ) : (
              <>
                <XAxis type="category" dataKey="label" interval={0} {...labelAxis} />
                <YAxis type="number" {...valueAxis} />
              </>
            )}
            <Tooltip
              cursor={{ fill: "var(--muted)" }}
              content={({ active, payload }) => {
                const bar = payload?.[0]?.payload as AnalysisBar | undefined;
                if (!active || !bar) return null;
                return (
                  <div className="rounded-md border border-border bg-card px-3 py-2 text-xs shadow-sm">
                    <p className="font-semibold text-foreground">{bar.label}</p>
                    <p className="text-muted-foreground">
                      {percent && bar.tone !== "plain" ? `${bar.value}% · ` : ""}
                      {bar.detail}
                    </p>
                  </div>
                );
              }}
            />
            {percent && chart.line !== null ? (
              <ReferenceLine
                {...(rows ? { x: chart.line } : { y: chart.line })}
                stroke="var(--foreground)"
                strokeDasharray="4 4"
                label={{
                  value: `Pass ${chart.line}%`,
                  position: rows ? "top" : "insideTopRight",
                  fontSize: 11,
                  fill: "var(--foreground)",
                }}
              />
            ) : null}
            <Bar
              dataKey="value"
              radius={rows ? [0, 4, 4, 0] : [4, 4, 0, 0]}
              maxBarSize={rows ? 22 : 48}
              isAnimationActive={false}
            >
              {chart.bars.map((bar, index) => (
                <Cell key={index} fill={FILL[bar.tone]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {tones.length > 0 ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {tones.map((tone) => (
            <li key={tone} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: FILL[tone] }} aria-hidden />
              {KEY[tone]}
            </li>
          ))}
        </ul>
      ) : null}

      <table className="sr-only">
        <caption>{chart.title}</caption>
        <thead>
          <tr>
            <th scope="col">{chart.item}</th>
            <th scope="col">{chart.valueLabel}</th>
            <th scope="col">Detail</th>
          </tr>
        </thead>
        <tbody>
          {chart.bars.map((bar, index) => (
            <tr key={index}>
              <th scope="row">{bar.label}</th>
              <td>{percent ? `${bar.value}%` : bar.value}</td>
              <td>
                {bar.detail}
                {bar.tone === "plain" ? "" : `, ${KEY[bar.tone].toLowerCase()}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
