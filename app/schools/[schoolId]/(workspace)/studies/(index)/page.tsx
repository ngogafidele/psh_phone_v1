import { ChevronRight, LayoutGrid, Pencil, Plus, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { ResponsiveTable, type ResponsiveColumn } from "@/components/shared/responsive-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { ClassCard } from "@/components/students/class-card";
import { PassLinesPanel } from "@/components/studies/pass-lines-panel";
import { RtbListDialog } from "@/components/studies/rtb-list-dialog";
import { DeleteTradeDialog, TradeDialog, TradeStatusToggle } from "@/components/studies/trade-dialog";
import { Button } from "@/components/ui/button";
import {
  NURSERY_LEVELS,
  PRIMARY_LEVELS,
  SECONDARY_LEVELS,
  TVET_LEVELS,
  levelSlug,
  sectionsOf,
} from "@/lib/academic-levels";
import { requireSchoolAccess } from "@/lib/authz";
import { getFeature } from "@/lib/features";
import { formatNumber, SECTION_LABELS } from "@/lib/format";
import { SchoolCategory, SchoolSection } from "@/lib/generated/prisma/enums";
import { getAcademicContext } from "@/lib/queries/academic";
import { listClassesWithCounts } from "@/lib/queries/students";
import { canManageStudies } from "@/lib/queries/staff";
import { listLevelSummaries, listTrades, type TradeRow } from "@/lib/queries/studies";
import { rtbTradeIndex } from "@/lib/rtb-list";
import { getPassLines } from "@/lib/queries/tvet";
import { levelOrder } from "@/lib/studies";
import { wordingFor } from "@/lib/wording";

export const metadata: Metadata = {
  title: getFeature("studies").name,
};

const SECTION_LEVELS: Record<SchoolSection, string[]> = {
  [SchoolSection.NURSERY]: NURSERY_LEVELS,
  [SchoolSection.PRIMARY]: PRIMARY_LEVELS,
  [SchoolSection.SECONDARY]: SECONDARY_LEVELS,
};

/**
 * The levels this school teaches, grouped by section, each with its count of
 * subjects and a link to its own page, where subjects are added. The levels
 * come from the school's classification (`lib/academic-levels.ts`).
 *
 * Below them, the school's classes this academic year, in level order, as the
 * Students overview shows them; each opens its marks (since 2026-10-26; it
 * used to open the roster under Students). Classes are created under
 * Students, not here.
 *
 * A TVET school (2026-12-09) calls its classes levels and its subjects
 * modules, and has a Trades section after the RTQF levels, where the trades
 * its levels and modules may name are managed.
 */
export default async function StudiesPage(
  props: PageProps<"/schools/[schoolId]/studies">,
) {
  const { schoolId } = await props.params;
  const access = await requireSchoolAccess(schoolId);
  const { school } = access;
  const w = wordingFor(school);

  const [summaries, classes, { academicYear }, canManage] = await Promise.all([
    listLevelSummaries(school),
    listClassesWithCounts(school.id),
    getAcademicContext(school.id),
    canManageStudies(access),
  ]);
  const [trades, passLines] = w.isTvet
    ? await Promise.all([
        listTrades(school.id, academicYear?.id ?? null),
        academicYear ? getPassLines(school.id, academicYear.id) : null,
      ])
    : [[], null];
  const inLevelOrder = levelOrder(school);
  const sortedClasses = [...classes].sort(
    (a, b) => inLevelOrder(a.level, b.level) || a.name.localeCompare(b.name),
  );
  const subjectsAt = (level: string) =>
    summaries.find((entry) => entry.level === level)?.subjects ?? 0;

  const groups =
    school.category === SchoolCategory.TVET
      ? [{ label: "RTQF levels", levels: TVET_LEVELS }]
      : sectionsOf(school).map((section) => ({
          label: SECTION_LABELS[section],
          levels: SECTION_LEVELS[section],
        }));

  const basePath = `/schools/${school.id}/studies`;

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Studies" },
        ]}
      />

      <PageHeader
        title="Studies"
        description={`Open ${w.aClass} to enter its marks and see its results. Each ${w.level} below holds its ${w.subjects}.`}
        actions={<DownloadMenu pdf={`${basePath}/export?format=pdf`} excel={`${basePath}/export`} />}
      />

      {/* Classes first: most people come here for a class's marks; the levels
          and their subjects are mostly for administrators and the DOS (SD-01). */}
      <section aria-labelledby="studies-classes" className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <div>
            <h2 id="studies-classes" className="text-base font-semibold tracking-tight md:text-lg">
              {w.Classes}
            </h2>
            <p className="text-sm text-muted-foreground">Open {w.aClass} to enter its marks and see its results.</p>
          </div>
          <p className="text-sm text-muted-foreground tabular-nums">
            {formatNumber(sortedClasses.length)} {sortedClasses.length === 1 ? w.class : w.classes}
            {academicYear ? ` · ${academicYear.name}` : ""}
          </p>
        </div>

        {sortedClasses.length === 0 ? (
          <EmptyState
            title={`No ${w.classes} yet`}
            description={`${w.Classes} for this academic year are created under Students.`}
            Icon={LayoutGrid}
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {sortedClasses.map((physicalClass) => (
              <li key={physicalClass.id} className="flex">
                <ClassCard
                  schoolId={school.id}
                  physicalClass={physicalClass}
                  academicYearName={academicYear?.name ?? null}
                  href={`${basePath}/classes/${physicalClass.id}`}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {groups.map((group) => (
        <section key={group.label} aria-labelledby={`levels-${group.label}`} className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id={`levels-${group.label}`} className="text-base font-semibold tracking-tight md:text-lg">
              {group.label}
            </h2>
            <p className="text-sm text-muted-foreground tabular-nums">
              {formatNumber(group.levels.length)} {group.levels.length === 1 ? w.level : w.levels}
            </p>
          </div>

          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {group.levels.map((level) => {
              const count = subjectsAt(level);

              return (
                <li key={level}>
                  <Link
                    href={`${basePath}/${levelSlug(level)}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-card px-3 py-3 ring-1 ring-border transition-colors outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{level}</span>
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        {count === 0
                          ? `No ${w.subjects}`
                          : `${formatNumber(count)} ${count === 1 ? w.subject : w.subjects}`}
                      </span>
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {w.isTvet ? (
        <TradesSection schoolId={school.id} trades={trades} canManage={canManage} yearName={academicYear?.name ?? null} />
      ) : null}

      {w.isTvet && passLines ? (
        <PassLinesPanel
          schoolId={school.id}
          lines={passLines.lines}
          yearName={academicYear?.name ?? null}
          canManage={canManage}
          note={
            passLines.source === "default"
              ? "These are RTB's lines, which every TVET school starts with."
              : passLines.source === "earlier"
                ? "Carried over from last year until changed."
                : passLines.updatedBy
                  ? `Last changed by ${passLines.updatedBy}.`
                  : ""
          }
        />
      ) : null}
    </main>
  );
}

/**
 * A TVET school's trades: each with its sector, RTB code, and the levels
 * (classes) this year and modules that name it. Managers add, edit,
 * switch off and delete them; everyone else sees the list.
 */
function TradesSection({
  schoolId,
  trades,
  canManage,
  yearName,
}: {
  schoolId: string;
  trades: TradeRow[];
  canManage: boolean;
  yearName: string | null;
}) {
  // Add a trade by hand, or a trade's modules from RTB's list (stage 4).
  const addButton = canManage ? (
    <div className="flex flex-wrap items-center gap-2">
      <RtbListDialog schoolId={schoolId} trades={rtbTradeIndex()} />
      <TradeDialog
        schoolId={schoolId}
        trigger={
          <Button variant="outline" size="sm">
            <Plus /> Add Trade
          </Button>
        }
      />
    </div>
  ) : null;

  const columns: ResponsiveColumn<TradeRow>[] = [
    { key: "name", header: "Trade", card: "title", cell: (trade) => trade.name },
    { key: "sector", header: "Sector", card: "meta", cell: (trade) => trade.sector },
    {
      key: "code",
      header: "Code",
      card: "detail",
      cell: (trade) => (trade.code ? <span className="font-mono text-xs">{trade.code}</span> : null),
    },
    {
      key: "classes",
      header: yearName ? `Levels · ${yearName}` : "Levels",
      cardLabel: "Levels",
      card: "detail",
      numeric: true,
      cell: (trade) => formatNumber(trade.classes),
    },
    { key: "modules", header: "Modules", card: "detail", numeric: true, cell: (trade) => formatNumber(trade.modules) },
    {
      key: "status",
      header: "Status",
      card: "badge",
      cell: (trade) => (
        <StatusBadge tone={trade.isActive ? "success" : "neutral"}>{trade.isActive ? "On" : "Switched off"}</StatusBadge>
      ),
    },
    ...(canManage
      ? [
          {
            key: "actions",
            header: <span className="sr-only">Actions</span>,
            card: "actions",
            className: "w-px whitespace-nowrap",
            cell: (trade: TradeRow) => (
              <div className="flex flex-wrap items-center gap-2">
                <TradeDialog
                  schoolId={schoolId}
                  existing={{ id: trade.id, name: trade.name, sector: trade.sector, code: trade.code }}
                  trigger={
                    <Button variant="outline" size="sm" aria-label={`Edit ${trade.name}`}>
                      <Pencil /> Edit
                    </Button>
                  }
                />
                <TradeStatusToggle
                  schoolId={schoolId}
                  tradeId={trade.id}
                  tradeName={trade.name}
                  isActive={trade.isActive}
                />
                <DeleteTradeDialog schoolId={schoolId} tradeId={trade.id} tradeName={trade.name} />
              </div>
            ),
          } satisfies ResponsiveColumn<TradeRow>,
        ]
      : []),
  ];

  return (
    <section aria-labelledby="studies-trades" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <h2 id="studies-trades" className="text-base font-semibold tracking-tight md:text-lg">
            Trades
          </h2>
          <p className="text-sm text-muted-foreground">
            A level takes its trade&apos;s modules and the modules every trade shares.
          </p>
        </div>
        {trades.length > 0 ? addButton : null}
      </div>

      {trades.length === 0 ? (
        <EmptyState
          title="No trades yet"
          description={
            canManage
              ? "Trades are optional. Add them to give each level its trade's modules, or add a trade with its modules from RTB's list."
              : "A school administrator or the Director of Studies adds the school's trades."
          }
          Icon={Wrench}
          action={addButton ?? undefined}
        />
      ) : (
        <ResponsiveTable
          label="Trades"
          rows={trades}
          columns={columns}
          rowKey={(trade) => trade.id}
          rowClassName={(trade) => (trade.isActive ? undefined : "text-muted-foreground")}
          className="md:overflow-hidden md:rounded-xl md:bg-card md:ring-1 md:ring-border"
        />
      )}
    </section>
  );
}
