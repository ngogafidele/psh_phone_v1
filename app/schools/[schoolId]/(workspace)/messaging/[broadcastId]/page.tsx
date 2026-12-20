import { Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { PageHeader } from "@/components/layout/page-header";
import { AutoRefresh } from "@/components/messaging/auto-refresh";
import { BroadcastRecipients } from "@/components/messaging/broadcast-recipients";
import { RetryFailedButton } from "@/components/messaging/retry-failed-button";
import { DownloadMenu } from "@/components/shared/download-menu";
import { EmptyState } from "@/components/shared/empty-state";
import { Card } from "@/components/ui/card";
import { requireSchoolAdmin } from "@/lib/authz";
import { formatDateTime, formatNumber } from "@/lib/format";
import { SmsStatus } from "@/lib/generated/prisma/enums";
import { creditsFor } from "@/lib/messaging/broadcast";
import { canResendSms } from "@/lib/messaging/resend-policy";
import { SMS_STATUS_LABELS } from "@/lib/messaging/status-labels";
import { getBroadcast, getWallet } from "@/lib/queries/messaging";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Message",
};

const ORDER = [
  SmsStatus.PENDING,
  SmsStatus.SENT,
  SmsStatus.DELIVERED,
  SmsStatus.FAILED,
] as const;

export default async function BroadcastPage(
  props: PageProps<"/schools/[schoolId]/messaging/[broadcastId]">,
) {
  const { schoolId, broadcastId } = await props.params;
  const searchParams = await props.searchParams;
  const rawStatus = Array.isArray(searchParams.status) ? searchParams.status[0] : searchParams.status;
  const statusFilter = (ORDER as readonly string[]).includes(rawStatus ?? "")
    ? (rawStatus as (typeof ORDER)[number])
    : undefined;
  // Administrators only, as the layout already enforces.
  const access = await requireSchoolAdmin(schoolId);
  const { school } = access;
  // Resending is paused for school users while Pindo sends (`canResendSms`).
  const canResend = await canResendSms(access.role === "SYSTEM_MONITOR");

  // Scoped to the resolved school: another school's message is a 404.
  const broadcast = await getBroadcast(school.id, broadcastId);

  if (!broadcast) {
    notFound();
  }

  const inFlight = broadcast.tally[SmsStatus.PENDING];
  const failed = broadcast.tally[SmsStatus.FAILED];
  const total = broadcast.recipients.length;
  // The Retry dialog's balance (decision Q4): only read when it can be offered.
  const balance =
    canResend && failed > 0 && inFlight === 0
      ? (await getWallet(school.id)).balance
      : null;
  // The counts are filters too (MS-22): the list below, narrowed on the page.
  const shown = statusFilter
    ? broadcast.recipients.filter((recipient) => recipient.latest.status === statusFilter)
    : broadcast.recipients;
  const basePath = `/schools/${school.id}/messaging/${broadcast.id}`;
  const chips = [
    { label: "All", status: undefined, count: total },
    ...ORDER.filter((status) => broadcast.tally[status] > 0).map((status) => ({
      label: SMS_STATUS_LABELS[status],
      status,
      count: broadcast.tally[status],
    })),
  ];

  return (
    <main id="main" tabIndex={-1} className="space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <AutoRefresh active={inFlight > 0} />

      <Breadcrumbs
        items={[
          { label: school.name, href: `/schools/${school.id}` },
          { label: "Messaging", href: `/schools/${school.id}/messaging` },
          { label: formatDateTime(broadcast.createdAt) },
        ]}
      />

      <PageHeader
        title={`Message of ${formatDateTime(broadcast.createdAt)}`}
        description={`Sent by ${broadcast.requestedBy} on ${formatDateTime(broadcast.createdAt)} to ${formatNumber(total)} ${total === 1 ? "parent" : "parents"}.`}
        actions={
          <>
            {balance !== null ? (
              <RetryFailedButton
                schoolId={school.id}
                broadcastId={broadcast.id}
                failed={failed}
                perMessage={creditsFor(broadcast.body)}
                balance={balance}
              />
            ) : null}
            <DownloadMenu
              pdf={`/schools/${school.id}/messaging/${broadcast.id}/export?format=pdf`}
              excel={`/schools/${school.id}/messaging/${broadcast.id}/export`}
            />
          </>
        }
      />

      <Card className="gap-3 px-4">
        <p className="text-sm whitespace-pre-wrap">{broadcast.body}</p>
        {inFlight > 0 ? (
          <p className="border-t border-border pt-3 text-sm text-muted-foreground" role="status">
            Still sending — this page updates on its own.
            {canResend && failed > 0 ? " Retry is available when sending finishes." : ""}
          </p>
        ) : null}
      </Card>

      {/* Each count filters the list (MS-22). */}
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {chips.map((chip) => {
          const active = chip.status === statusFilter;

          return (
            <Link
              key={chip.label}
              href={chip.status ? `${basePath}?status=${chip.status}` : basePath}
              aria-current={active ? "page" : undefined}
              scroll={false}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors outline-none pointer-coarse:h-11 pointer-coarse:px-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input hover:bg-secondary",
              )}
            >
              {chip.label}
              <span className={cn("tabular-nums", active ? "font-semibold" : "text-muted-foreground")}>
                {formatNumber(chip.count)}
              </span>
            </Link>
          );
        })}
      </nav>

      {/* Accepted is not arrived (messaging.md). */}
      {broadcast.tally[SmsStatus.SENT] > 0 ? (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {SMS_STATUS_LABELS[SmsStatus.SENT]}: the provider took the message;
          delivery to the phone is not confirmed yet. Check delivery asks again.
        </p>
      ) : null}

      {shown.length === 0 ? (
        <EmptyState title="No parents with that status" description="Choose another status to see the rest." />
      ) : (
        <BroadcastRecipients schoolId={school.id} recipients={shown} />
      )}
    </main>
  );
}
