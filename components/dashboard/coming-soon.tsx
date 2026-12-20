import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getFeature, type FeatureKey } from "@/lib/features";
import { cn } from "@/lib/utils";

/**
 * Shared body for the five features that are routed but not yet built.
 *
 * They exist so the navigation is complete and the route structure is ready to
 * extend — not as a preview of unfinished work.
 */
export function ComingSoon({
  featureKey,
  schoolId,
  schoolName,
}: {
  featureKey: FeatureKey;
  schoolId: string;
  schoolName: string;
}) {
  const feature = getFeature(featureKey);

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: schoolName, href: `/schools/${schoolId}` },
          { label: feature.name },
        ]}
      />

      <PageHeader title={feature.name} description={feature.description} />

      <Card className="items-center gap-4 border border-dashed border-border px-6 py-16 text-center ring-0">
        <span
          aria-hidden
          className={cn(
            "flex size-12 items-center justify-center rounded-xl",
            feature.accent.icon,
          )}
        >
          <feature.Icon className="size-6" />
        </span>

        <div className="space-y-1.5">
          <p className="text-lg font-semibold tracking-tight">Coming soon</p>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            {feature.name} is not part of this phase. Students and Discipline
            are available now, and this section will be built on the same
            foundations.
          </p>
        </div>

        <Button
          variant="outline"
          // Rendered as an <a>; see the note on the discipline dashboard.
          nativeButton={false}
          render={<Link href={`/schools/${schoolId}`} />}
        >
          <ArrowLeft /> Back to dashboard
        </Button>
      </Card>
    </main>
  );
}
