import { Info } from "lucide-react";

import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { MarksBarChart } from "@/components/studies/marks/marks-bar-chart";
import type { MarksAnalysis } from "@/lib/marks-analysis";

/**
 * A marks analysis (2026-12-16): its figures as tiles, then its charts, side
 * by side on a wide screen. Shown only to who manages Studies (and, on a mark
 * sheet, the subject's teachers), as the downloads are.
 */
export function MarksAnalysisPanel({
  analysis,
  title = "Analysis",
  description,
}: {
  analysis: MarksAnalysis;
  title?: string;
  description?: string;
}) {
  return (
    <section aria-labelledby="marks-analysis" className="space-y-3">
      <div>
        <h2 id="marks-analysis" className="text-base font-semibold tracking-tight md:text-lg">
          {title}
        </h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>

      {analysis.stats.length > 0 ? (
        <StatGrid className={analysis.stats.length === 6 ? "lg:grid-cols-3 xl:grid-cols-6" : undefined}>
          {analysis.stats.map((stat) => (
            <StatCard key={stat.label} label={stat.label} value={stat.value} hint={stat.hint ?? undefined} />
          ))}
        </StatGrid>
      ) : null}

      {analysis.note ? (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-px size-3.5 shrink-0" aria-hidden />
          {analysis.note}
        </p>
      ) : null}

      <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
        {analysis.charts.map((chart) => (
          <MarksBarChart key={chart.id} chart={chart} />
        ))}
      </div>
    </section>
  );
}
