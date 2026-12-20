import { CheckCheck, CircleAlert, MessagesSquare, Plus, Send } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { BroadcastHistory } from "@/components/messaging/broadcast-history";
import { CheckAllPanel } from "@/components/messaging/check-all-panel";
import { FailedNotices } from "@/components/messaging/failed-notices";
import { ResendAllNoticesButton } from "@/components/messaging/resend-all-notices-button";
import { CreditRequestHistory, WalletCard } from "@/components/messaging/wallet-card";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { canUseFeature, requireSchoolAdmin } from "@/lib/authz";
import { wordingFor } from "@/lib/wording";
import { prisma } from "@/lib/db";
import { formatNumber } from "@/lib/format";
import { SmsStatus } from "@/lib/generated/prisma/enums";
import { CHECK_ALL_LIMIT, countStillSent, getCheckAllRun } from "@/lib/messaging/check-all";
import { canResendSms } from "@/lib/messaging/resend-policy";
import {
  BROADCAST_HISTORY_LIMIT,
  getMessagingOverview,
  getWallet,
  listBroadcasts,
  listFailedDisciplineNotices,
} from "@/lib/queries/messaging";

export const metadata: Metadata = {
  title: "Messaging",
};

export default async function MessagingPage(
  props: PageProps<"/schools/[schoolId]/messaging">,
) {
  const { schoolId } = await props.params;
  // Administrators only, as the layout already enforces.
  const access = await requireSchoolAdmin(schoolId);
  const { school } = access;
  // Discipline texts are sent again from here only while Discipline is on.
  const showsDiscipline = await canUseFeature(access, "discipline");
  // Resending is paused for school users while Pindo sends (`canResendSms`).
  const canResend = await canResendSms(access.role === "SYSTEM_MONITOR");

  const [overview, broadcasts, wallet, failed, stillSent] = await Promise.all([
    getMessagingOverview(school.id),
    listBroadcasts(school.id),
    getWallet(school.id),
    showsDiscipline ? listFailedDisciplineNotices(school.id) : null,
    countStillSent(prisma, school.id),
  ]);
  const checkAllRun = getCheckAllRun(school.id);
  // The last 7 days only (FAILED_WINDOW_DAYS), as the failed list below. Shown to
  // everyone on this page since 2026-11-03; it was System Monitors only before.
  const failedCount = overview.failedLastWeek;

  const basePath = `/schools/${school.id}/messaging`;

  const newMessage = (
    <Button nativeButton={false} render={<Link href={`${basePath}/new`} />}>
      <Plus />
      New message
    </Button>
  );

  return (
    <main id="main" tabIndex={-1} className="space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Messaging" },
        ]}
      />

      <PageHeader
        title="Messaging"
        description={`SMS to the parents you choose — by ${wordingFor(school).class}, or one family at a time — and whether each one arrived.`}
        actions={
          <>
            {/* The main action first: on a phone it is the first, widest button. */}
            {newMessage}
            <DownloadMenu pdf={`${basePath}/export?format=pdf`} excel={`${basePath}/export`} />
          </>
        }
      />

      <WalletCard schoolId={school.id} wallet={wallet} canRequest />

      <StatGrid>
        <StatCard
          label="Messages written"
          value={formatNumber(overview.broadcasts)}
          hint="Each to one or more parents"
          Icon={MessagesSquare}
          tone="primary"
        />
        <StatCard
          label="Accepted"
          value={formatNumber(overview.tally[SmsStatus.SENT])}
          hint="Queued by the provider, not yet confirmed"
          Icon={Send}
          tone="info"
        />
        <StatCard
          label="Delivered"
          value={formatNumber(overview.tally[SmsStatus.DELIVERED])}
          hint="Confirmed on the parent's phone"
          Icon={CheckCheck}
          tone="success"
        />
        <StatCard
          label="Failed"
          // A non-breaking space keeps the blank card as tall as the others.
          value={failedCount === null ? "\u00a0" : formatNumber(failedCount)}
          hint="In the last 7 days, discipline notices included; a resend counts once"
          Icon={CircleAlert}
          tone={failedCount ? "danger" : "default"}
        />
      </StatGrid>

      {stillSent > 0 || checkAllRun ? (
        <CheckAllPanel
          schoolId={school.id}
          stillSent={stillSent}
          limit={CHECK_ALL_LIMIT}
          run={checkAllRun}
        />
      ) : null}

      <section aria-labelledby="messaging-history" className="space-y-4">
        <div className="space-y-1">
          <h2 id="messaging-history" className="text-lg font-semibold tracking-tight">
            History
          </h2>
          <p className="text-sm text-muted-foreground">
            {broadcasts.length === BROADCAST_HISTORY_LIMIT
              ? `The ${BROADCAST_HISTORY_LIMIT} most recent messages. `
              : ""}
            Each parent is counted by their latest attempt, so a retry that
            got through no longer counts as failed.
          </p>
        </div>

        {broadcasts.length === 0 ? (
          <EmptyState
            title="No messages sent yet"
            description="Write a message and choose whose parents should receive it."
            Icon={MessagesSquare}
            action={newMessage}
          />
        ) : (
          <BroadcastHistory broadcasts={broadcasts} basePath={basePath} />
        )}
      </section>

      {wallet.requests.length > 0 ? (
        <section aria-labelledby="messaging-requests" className="space-y-4">
          <div className="space-y-1">
            <h2 id="messaging-requests" className="text-lg font-semibold tracking-tight">
              Message requests
            </h2>
            <p className="text-sm text-muted-foreground">
              What this school asked the System Monitor for, and what was granted.
            </p>
          </div>
          <CreditRequestHistory wallet={wallet} />
        </section>
      ) : null}

      {failed && failed.total > 0 ? (
        <section aria-labelledby="messaging-failed" className="space-y-4">
          {/* A danger callout with the count and Text all again (messaging.md, MS-05). */}
          <div className="flex flex-col gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1 text-danger-strong">
              <h2 id="messaging-failed" className="text-lg font-semibold tracking-tight">
                {formatNumber(failed.total)} failed discipline {failed.total === 1 ? "text" : "texts"}
              </h2>
              <p className="text-sm">
                {failed.total > failed.notices.length
                  ? `The ${failed.notices.length} most recent of ${formatNumber(failed.total)}. `
                  : ""}
                Texts to parents about a violation that did not reach them, from the last 7 days.
                A failed text is not charged; sending it again is.
              </p>
            </div>
            {canResend ? (
              <ResendAllNoticesButton schoolId={school.id} failed={failed.notices.length} />
            ) : null}
          </div>
          <FailedNotices schoolId={school.id} notices={failed.notices} canResend={canResend} />
        </section>
      ) : null}
    </main>
  );
}
