import { ArrowRight, MapPin, Trash2, UserRound, Users } from "lucide-react";
import Link from "next/link";

import { SchoolFeaturesDialog } from "@/components/schools/school-features-dialog";
import { SchoolLogo } from "@/components/shared/profile-photo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SchoolClassificationDialog } from "@/components/schools/school-classification-dialog";
import {
  formatNumber,
  RESIDENCY_LABELS,
  SCHOOL_CATEGORY_LABELS,
  schoolLevelsLabel,
} from "@/lib/format";
import { FEATURES } from "@/lib/features";
import type { SchoolWithStats } from "@/lib/queries/schools";

/**
 * One school, as a card on the system overview.
 *
 * The body is a single link rather than a div with a nested anchor, so the
 * clickable region and the focusable region are the same element — one tab
 * stop, one obvious focus ring, and it reads correctly to a screen reader. The
 * feature switches sit in a strip below it, outside the link, because a button
 * inside an anchor is invalid.
 */
export function SchoolCard({ school }: { school: SchoolWithStats }) {
  // In sidebar order, whatever order the settings were read in.
  const off = FEATURES.filter((feature) => school.switchedOff.includes(feature.key)).map(
    (feature) => feature.name,
  );

  return (
    <div className="flex w-full flex-col overflow-hidden rounded-xl bg-card ring-1 ring-border transition-all has-[>a:hover]:ring-2 has-[>a:hover]:ring-primary/40">
      <Link
        href={`/schools/${school.id}`}
        className="group/school flex flex-1 flex-col gap-5 rounded-t-xl p-5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <div className="flex items-start gap-4">
          <SchoolLogo
            name={school.name}
            publicId={school.logoPublicId}
            className="size-12 rounded-xl text-base"
            pixels={96}
          />

          <div className="min-w-0 flex-1 space-y-1.5">
            <h3 className="text-lg leading-snug font-semibold tracking-tight break-words">
              {school.name}
            </h3>

            <div className="flex flex-wrap items-center gap-1.5">
              <Badge>{SCHOOL_CATEGORY_LABELS[school.category]}</Badge>
              <Badge variant="secondary">{schoolLevelsLabel(school)}</Badge>
              <Badge variant="outline">{RESIDENCY_LABELS[school.residency]}</Badge>
            </div>
          </div>
        </div>

        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <MapPin className="size-4 shrink-0" aria-hidden />
          <span className="truncate">{school.location}</span>
        </p>

        <div className="mt-auto flex items-center justify-between border-t border-border pt-4">
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Users className="size-4 shrink-0" aria-hidden />
              <span className="font-medium text-foreground tabular-nums">
                {formatNumber(school.studentCount)}
              </span>
              {school.studentCount === 1 ? "student" : "students"}
            </span>
            {/* Logins: administrators and staff who can sign in to this school. */}
            <span className="flex items-center gap-1.5">
              <UserRound className="size-4 shrink-0" aria-hidden />
              <span className="font-medium text-foreground tabular-nums">
                {formatNumber(school.userCount)}
              </span>
              {school.userCount === 1 ? "user" : "users"}
            </span>
          </span>

          <span className="flex items-center gap-2">
            {school.isActive ? (
              <span className="flex items-center gap-1.5 text-xs font-medium text-success-strong">
                <span className="size-1.5 rounded-full bg-success" aria-hidden />
                Active
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span
                  className="size-1.5 rounded-full bg-muted-foreground"
                  aria-hidden
                />
                Inactive
              </span>
            )}

            <ArrowRight
              className="size-4 text-muted-foreground transition-transform group-hover/school:translate-x-0.5 group-hover/school:text-primary"
              aria-hidden
            />
          </span>
        </div>
      </Link>

      {/* The note on its own line and the buttons wrapping, so nothing is
          squeezed or clipped on a phone (SM-03). */}
      <div className="space-y-2 border-t border-border px-5 py-3">
        <p className="text-sm text-muted-foreground">
          {off.length === 0 ? "All features on" : `Off: ${off.join(", ")}`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <SchoolClassificationDialog
            schoolId={school.id}
            schoolName={school.name}
            classification={{
              category: school.category,
              type: school.type,
              hasNursery: school.hasNursery,
            }}
          />
          <SchoolFeaturesDialog
            schoolId={school.id}
            schoolName={school.name}
            switchedOff={school.switchedOff}
          />
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<Link href={`/schools/${school.id}/deleted`} />}
          >
            <Trash2 />
            Deleted
          </Button>
        </div>
      </div>
    </div>
  );
}
