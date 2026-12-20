import { SmsProviderSwitch } from "@/components/schools/sms-provider-switch";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { SmsProviderKind } from "@/lib/generated/prisma/enums";
import { SMS_PROVIDER_LABELS } from "@/lib/messaging";
import type { SmsProviderSummary } from "@/lib/queries/sms-monitor";

/** The real providers, in the order they are tried when none is chosen. */
const PROVIDERS = [SmsProviderKind.SWIFTQOM, SmsProviderKind.PINDO] as const;

/**
 * The SMS provider, on the System Monitor's page (2026-11-03): which one new
 * messages go through, and a switch to the other. Switching is manual only.
 *
 * The page leaves it out when neither provider is configured, as nothing in
 * the UI says SMS is unconfigured (a product decision, 2026-09-25).
 */
export function SmsProviderPanel({ summary }: { summary: SmsProviderSummary }) {
  const activeLabel = SMS_PROVIDER_LABELS[summary.active];

  return (
    <section aria-labelledby="sms-provider" className="space-y-4">
      <div className="space-y-1">
        <h2 id="sms-provider" className="text-lg font-semibold tracking-tight">
          SMS provider
        </h2>
        <p className="text-sm text-muted-foreground">
          New messages from every school go through {activeLabel}.
          {summary.lastSwitch
            ? ` Last switched to ${SMS_PROVIDER_LABELS[summary.lastSwitch.provider]} by ${summary.lastSwitch.by}, ${formatDateTime(summary.lastSwitch.at)}.`
            : null}
        </p>
      </div>

      <p
        role="status"
        className="flex items-center gap-2 rounded-xl bg-success-soft px-4 py-3 text-base font-semibold text-success-strong"
      >
        <span aria-hidden className="size-2 rounded-full bg-success" />
        Sending with {activeLabel}
      </p>

      <Card className="gap-0 py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Provider</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {PROVIDERS.map((provider) => {
              const label = SMS_PROVIDER_LABELS[provider];
              const configured = summary.configured.includes(provider);
              const active = provider === summary.active;

              return (
                <TableRow key={provider}>
                  <TableCell className="font-medium">{label}</TableCell>
                  <TableCell>
                    {active ? (
                      <StatusBadge tone="success">
                        Sending
                      </StatusBadge>
                    ) : configured ? (
                      <StatusBadge tone="neutral">Ready</StatusBadge>
                    ) : (
                      <StatusBadge tone="neutral">
                        Not set up on this server
                      </StatusBadge>
                    )}
                  </TableCell>
                  <TableCell>
                    {configured && !active ? (
                      <div className="flex justify-end">
                        <SmsProviderSwitch
                          provider={provider}
                          label={label}
                          activeLabel={activeLabel}
                        />
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Card>
    </section>
  );
}
