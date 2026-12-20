import { BookOpen, MessageSquare, Settings, ShieldAlert, TriangleAlert, Users, UserSquare2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { FeatureCard } from "@/components/dashboard/feature-card";
import { ContextChip } from "@/components/layout/page-header";
import { DownloadMenu } from "@/components/shared/download-menu";
import { SchoolLogo } from "@/components/shared/profile-photo";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { buttonVariants } from "@/components/ui/button";
import { requireSchoolAccess } from "@/lib/authz";
import { FEATURES, featureHref, type FeatureKey } from "@/lib/features";
import { formatDate, formatNumber } from "@/lib/format";
import { getFeatureNav } from "@/lib/navigation";
import { getAcademicContext } from "@/lib/queries/academic";
import { getDashboardStats } from "@/lib/queries/dashboard";
import { wordingFor } from "@/lib/wording";

export async function generateMetadata(
  props: PageProps<"/schools/[schoolId]">,
): Promise<Metadata> {
  const { schoolId } = await props.params;
  const { school } = await requireSchoolAccess(schoolId);

  return { title: school.name };
}

/**
 * The school's first screen (dashboard.md): who and when, up to four key
 * figures, anything that needs attention, then one card per feature. Every
 * figure is one the page already loaded; nothing here needs a new query.
 */
export default async function SchoolDashboardPage(
  props: PageProps<"/schools/[schoolId]">,
) {
  const { schoolId } = await props.params;

  // Re-checked here rather than trusting the layout: a page must not depend on
  // a parent having guarded it. `getCurrentUser` is request-cached, so this is
  // effectively free.
  const access = await requireSchoolAccess(schoolId);
  const { school } = access;
  const w = wordingFor(school);

  const [{ academicYear, term }, stats, nav] = await Promise.all([
    getAcademicContext(school.id),
    getDashboardStats(school.id),
    getFeatureNav(access),
  ]);

  const offered = (key: FeatureKey) => !nav.hidden.includes(key);
  const hrefFor = (key: FeatureKey) => nav.hrefs[key] ?? featureHref(school.id, key);

  const statsByFeature: Partial<Record<FeatureKey, string>> = {
    students: `${formatNumber(stats.students)} ${
      stats.students === 1 ? "student" : "students"
    } · ${formatNumber(stats.classes)} ${
      stats.classes === 1 ? w.class : w.classes
    }`,
    staff: `${formatNumber(stats.staff)} ${
      stats.staff === 1 ? "staff member" : "staff"
    }`,
    discipline: term
      ? `${formatNumber(stats.disciplineRecordsThisTerm)} recorded in ${term.name}`
      : `${formatNumber(stats.violations)} violations configured`,
    studies: `${formatNumber(stats.subjects)} ${
      stats.subjects === 1 ? w.subject : w.subjects
    } offered`,
    messaging: `${formatNumber(stats.smsWallet)} SMS left in the wallet${
      term ? ` · ${formatNumber(stats.smsSentThisTerm)} sent in ${term.name}` : ""
    }`,
  };

  // Up to four figures, only for features this person is offered (DB-06). An
  // empty one says how to start (DB-12).
  const figures = [
    offered("students") && {
      key: "students",
      label: "Students",
      value: formatNumber(stats.students),
      hint:
        stats.students === 0
          ? "Register your first student"
          : `${formatNumber(stats.classes)} ${stats.classes === 1 ? w.class : w.classes}`,
      href: hrefFor("students"),
      Icon: Users,
    },
    offered("staff") && {
      key: "staff",
      label: "Staff",
      value: formatNumber(stats.staff),
      hint: stats.staff === 0 ? "Add your first staff member" : undefined,
      href: hrefFor("staff"),
      Icon: UserSquare2,
    },
    offered("discipline") &&
      term && {
        key: "discipline",
        label: "Violations recorded",
        value: formatNumber(stats.disciplineRecordsThisTerm),
        hint: `In ${term.name}`,
        href: hrefFor("discipline"),
        Icon: ShieldAlert,
      },
    offered("messaging")
      ? {
          key: "messaging",
          label: "SMS left",
          value: formatNumber(stats.smsWallet),
          hint: term ? `${formatNumber(stats.smsSentThisTerm)} sent in ${term.name}` : "In the school's wallet",
          href: hrefFor("messaging"),
          Icon: MessageSquare,
        }
      : offered("studies") && {
          key: "studies",
          label: w.Subjects,
          value: formatNumber(stats.subjects),
          hint: stats.subjects === 0 ? `Add the ${w.subjects} you teach` : "Offered",
          href: hrefFor("studies"),
          Icon: BookOpen,
        },
  ].filter((figure) => Boolean(figure)) as {
    key: string;
    label: string;
    value: string;
    hint?: string;
    href: string;
    Icon: typeof Users;
  }[];

  // Only what this page already knows (DB-10); shown only when there is some.
  const attention = [
    offered("messaging") && stats.smsWallet <= 0
      ? {
          key: "sms",
          text: "The school has no SMS left, so no texts can go to parents.",
          linkLabel: "Go to Messaging",
          href: hrefFor("messaging"),
        }
      : null,
    !academicYear && nav.settings
      ? {
          key: "year",
          text: `No academic year is set up yet, so ${w.classes} and terms cannot be used.`,
          linkLabel: "Go to settings",
          href: `/schools/${school.id}/settings`,
        }
      : null,
  ].filter((item) => item !== null);

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-6 sm:px-6 sm:py-8 md:space-y-8 lg:px-8">
      {/* Identity strip (DB-07): logo, name, year and term. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <SchoolLogo
            name={school.name}
            publicId={school.logoPublicId}
            className="size-10 rounded-lg text-sm"
            pixels={80}
          />
          <div className="min-w-0 space-y-1">
            <h1 className="text-xl font-semibold tracking-tight break-words md:text-2xl">
              {school.name}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {academicYear ? (
                <>
                  <ContextChip>
                    {academicYear.name}
                    {term ? ` · ${term.name}` : ""}
                  </ContextChip>
                  {term ? (
                    <span>
                      {formatDate(term.startDate)} – {formatDate(term.endDate)}
                    </span>
                  ) : null}
                </>
              ) : (
                <span>No academic year has been set up for this school yet.</span>
              )}
            </div>
          </div>
        </div>

        <div
          data-print="hide"
          className="flex flex-wrap items-center gap-2 sm:shrink-0 max-sm:[&>*]:grow"
        >
          {nav.settings ? (
            <Link
              href={`/schools/${school.id}/settings`}
              className={buttonVariants({ variant: "outline" })}
            >
              <Settings /> Settings
            </Link>
          ) : null}
          <DownloadMenu
            pdf={`/schools/${school.id}/export?format=pdf`}
            excel={`/schools/${school.id}/export`}
          />
        </div>
      </div>

      {figures.length > 0 ? (
        <section aria-labelledby="key-figures">
          <h2 id="key-figures" className="sr-only">
            Key figures
          </h2>
          <StatGrid>
            {figures.map((figure) => (
              <StatCard
                key={figure.key}
                label={figure.label}
                value={figure.value}
                hint={figure.hint}
                href={figure.href}
                Icon={figure.Icon}
              />
            ))}
          </StatGrid>
        </section>
      ) : null}

      {attention.length > 0 ? (
        <section aria-labelledby="attention" className="space-y-2">
          <h2 id="attention" className="text-base font-semibold tracking-tight">
            Needs attention
          </h2>
          <ul className="space-y-2">
            {attention.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className="flex min-h-11 items-start gap-3 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2.5 text-sm text-warning-strong outline-none transition-colors hover:border-warning focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    {item.text}{" "}
                    <span className="font-medium underline underline-offset-2">{item.linkLabel}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="school-features" className="space-y-3">
        {/* h1 → h2 → the cards' h3 (DB-09). */}
        <h2 id="school-features" className="text-base font-semibold tracking-tight">
          School features
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-4">
          {FEATURES.filter((feature) => offered(feature.key)).map((feature) => (
            <li key={feature.key} className="flex">
              <FeatureCard
                feature={feature}
                schoolId={school.id}
                href={nav.hrefs[feature.key]}
                stat={statsByFeature[feature.key]}
              />
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
