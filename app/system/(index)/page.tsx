import {
  Building2,
  FileText,
  GraduationCap,
  MessageSquareText,
  Users,
  Wallet,
  WalletCards,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { AccountLinksPanel } from "@/components/schools/account-links-panel";
import { CreateSchoolDialog } from "@/components/schools/create-school-dialog";
import { CreditRequestsPanel } from "@/components/schools/credit-requests-panel";
import { SchoolAdminsPanel } from "@/components/schools/school-admins-panel";
import { SchoolCard } from "@/components/schools/school-card";
import { SmsProviderPanel } from "@/components/schools/sms-provider-panel";
import { SystemMonitorsPanel } from "@/components/schools/system-monitors-panel";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { requireSystemMonitor } from "@/lib/authz";
import { formatNumber } from "@/lib/format";
import { listOpenAccountLinks } from "@/lib/queries/account-links";
import {
  listSchoolAdministrators,
  listSchoolsForUser,
  listSystemMonitors,
  summariseSchools,
} from "@/lib/queries/schools";
import {
  getSchoolBalances,
  getSmsProviderSummary,
  getUnusedGrantedSms,
  listCreditRequestsForMonitor,
} from "@/lib/queries/sms-monitor";

export const metadata: Metadata = {
  title: "Schools",
};

export default async function SystemPage() {
  // Re-checked here rather than relying on the layout having guarded it.
  // `getCurrentUser` is request-cached, so this costs nothing.
  const user = await requireSystemMonitor();

  const [
    schools,
    creditRequests,
    wallets,
    balances,
    administrators,
    monitors,
    accountLinks,
    smsProvider,
  ] = await Promise.all([
      listSchoolsForUser(user),
      listCreditRequestsForMonitor(),
      getUnusedGrantedSms(),
      getSchoolBalances(),
      listSchoolAdministrators(),
      listSystemMonitors(),
      listOpenAccountLinks(),
      getSmsProviderSummary(),
    ]);
  const totals = summariseSchools(schools);
  const allocatable = schools.map((school) => ({
    id: school.id,
    name: school.name,
    balance: balances[school.id] ?? 0,
  }));

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[96rem] flex-1 space-y-8 px-4 py-6 sm:py-8 md:px-6">
      <PageHeader
        title="Schools"
        description="Every school on the system. Select one to manage its students, staff and discipline."
        actions={
          <>
            {/* The main action first: on a phone it is the first, widest button. */}
            <CreateSchoolDialog />
            {/* A file download, so a plain link the browser saves. */}
            <Button
              variant="outline"
              nativeButton={false}
              render={<a href="/system/contract" download />}
            >
              <FileText /> Service agreement
            </Button>
          </>
        }
      />

      {/* The page is long: a bar to jump to each part (SM-01). Links, so Back works. */}
      <nav aria-label="On this page" className="flex flex-wrap gap-2">
        {[
          { href: "#schools", label: "Schools", Icon: Building2 },
          { href: "#sms", label: "SMS", Icon: MessageSquareText },
          { href: "#accounts", label: "Accounts", Icon: Users },
          { href: "/system/finances", label: "Finances", Icon: Wallet },
        ].map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-input px-3 text-sm font-medium transition-colors outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11 pointer-coarse:px-4"
          >
            <Icon className="size-4 text-muted-foreground" aria-hidden />
            {label}
            {label === "SMS" && creditRequests.pending.length > 0 ? (
              <span className="rounded-full bg-warning-soft px-1.5 text-xs font-semibold text-warning-strong tabular-nums">
                {formatNumber(creditRequests.pending.length)}
                <span className="sr-only"> waiting</span>
              </span>
            ) : null}
          </Link>
        ))}
      </nav>

      {schools.length > 0 ? (
        <StatGrid className="xl:grid-cols-5">
          <StatCard
            label="Schools"
            value={formatNumber(totals.schools)}
            Icon={Building2}
            tone="primary"
          />
          <StatCard
            label="Active schools"
            value={formatNumber(totals.activeSchools)}
            Icon={GraduationCap}
            tone="success"
          />
          <StatCard
            label="Total students"
            value={formatNumber(totals.students)}
            hint="Across all listed schools"
            Icon={Users}
          />
          <StatCard
            label="Message requests"
            value={formatNumber(creditRequests.pending.length)}
            hint="Waiting for your decision"
            Icon={WalletCards}
            tone={creditRequests.pending.length > 0 ? "warning" : "default"}
          />
          <StatCard
            label="Unused SMS in wallets"
            value={formatNumber(wallets.balance)}
            hint={`Of ${formatNumber(wallets.granted)} granted to schools`}
            Icon={MessageSquareText}
            tone="info"
          />
        </StatGrid>
      ) : null}

      <section id="schools" aria-labelledby="schools-heading" className="scroll-mt-20 space-y-4">
        <h2 id="schools-heading" className="text-lg font-semibold tracking-tight">
          Schools
        </h2>
        {schools.length === 0 ? (
          <EmptyState
            title="No schools yet"
            description="Create the first school to get started."
            Icon={Building2}
            action={<CreateSchoolDialog />}
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {schools.map((school) => (
              <li key={school.id} className="flex">
                <SchoolCard school={school} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="sms" aria-label="SMS" className="scroll-mt-20 space-y-8">
        {schools.length > 0 ? (
          <CreditRequestsPanel requests={creditRequests} schools={allocatable} />
        ) : null}

        {smsProvider.configured.length > 0 ? <SmsProviderPanel summary={smsProvider} /> : null}
      </section>

      <section id="accounts" aria-label="Accounts" className="scroll-mt-20 space-y-8">
        {administrators.length > 0 ? (
          <SchoolAdminsPanel administrators={administrators} />
        ) : null}

        <AccountLinksPanel
          rows={accountLinks.rows}
          truncated={accountLinks.truncated}
          currentUserId={user.id}
        />

        <SystemMonitorsPanel monitors={monitors} currentUserId={user.id} />
      </section>
    </main>
  );
}
