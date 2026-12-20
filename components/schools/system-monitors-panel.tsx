import { resetMonitorPasswordAction } from "@/app/system/account-actions";
import { AddMonitorDialog } from "@/components/schools/add-monitor-dialog";
import { MonitorAccessButton } from "@/components/schools/monitor-access-button";
import { ResetPasswordDialog } from "@/components/shared/reset-password-dialog";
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
import { accountSummary, signInNameOf } from "@/lib/account-names";
import type { SystemMonitorRow } from "@/lib/queries/schools";

/**
 * The System Monitors, on the System Monitor's page: add one, switch another's
 * access off or on, reset another's password. One's own row offers neither —
 * that is what Change password is for, and a monitor never locks themselves out.
 */
export function SystemMonitorsPanel({
  monitors,
  currentUserId,
}: {
  monitors: SystemMonitorRow[];
  currentUserId: string;
}) {
  const active = monitors.filter((monitor) => monitor.isActive).length;

  return (
    <section aria-labelledby="system-monitors" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 id="system-monitors" className="text-lg font-semibold tracking-tight">
            System Monitors
          </h2>
          <p className="text-sm text-muted-foreground">
            {active} active {active === 1 ? "monitor" : "monitors"}, with access to every school.
          </p>
        </div>
        <AddMonitorDialog />
      </div>

      <details className="group rounded-xl ring-1 ring-border">
        <summary className="cursor-pointer rounded-xl px-4 py-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
          All System Monitors ({monitors.length})
        </summary>
        <Card className="gap-0 rounded-t-none py-0 ring-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Monitor</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {monitors.map((monitor) => {
                const self = monitor.id === currentUserId;

                return (
                  <TableRow key={monitor.id}>
                    <TableCell>
                      <p className="font-medium">
                        {monitor.name}
                        {self ? (
                          <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>
                        ) : null}
                      </p>
                      <p className="text-xs text-muted-foreground">{accountSummary(monitor)}</p>
                    </TableCell>
                    <TableCell>
                      {!monitor.isActive ? (
                        <StatusBadge tone="neutral">
                          Deactivated
                        </StatusBadge>
                      ) : monitor.mustChangePassword ? (
                        <StatusBadge tone="warning">
                          Password not set yet
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="success">
                          Active
                        </StatusBadge>
                      )}
                    </TableCell>
                    <TableCell>
                      {self ? null : (
                        <div className="flex flex-wrap justify-end gap-2">
                          {monitor.isActive ? (
                            <ResetPasswordDialog
                              name={monitor.name}
                              signInName={signInNameOf(monitor)}
                              reset={resetMonitorPasswordAction.bind(null, monitor.id)}
                              viewer="monitor"
                            />
                          ) : null}
                          <MonitorAccessButton
                            userId={monitor.id}
                            name={monitor.name}
                            active={monitor.isActive}
                          />
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      </details>
    </section>
  );
}
