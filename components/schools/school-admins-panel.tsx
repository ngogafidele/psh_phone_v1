import { resetAdminPasswordAction } from "@/app/system/account-actions";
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
import type { SchoolAdministrator } from "@/lib/queries/schools";

/**
 * School administrators, on the System Monitor's page, with whether each has
 * chosen their own password yet.
 *
 * An administrator who has not is waiting on their setup link, which System
 * links lists until it is used. Reset is for a chosen password that was
 * forgotten: it issues a RESET link.
 */
export function SchoolAdminsPanel({
  administrators,
}: {
  administrators: SchoolAdministrator[];
}) {
  const waiting = administrators.filter(
    (admin) => admin.user.mustChangePassword,
  ).length;

  return (
    <section aria-labelledby="school-admins" className="space-y-4">
      <div className="space-y-1">
        <h2 id="school-admins" className="text-lg font-semibold tracking-tight">
          School administrators
        </h2>
        <p className="text-sm text-muted-foreground">
          {waiting === 0
            ? "Every administrator has set their own password."
            : `${waiting} ${waiting === 1 ? "administrator has" : "administrators have"} not yet set their password. Their links are under System links.`}
        </p>
      </div>

      <details className="group rounded-xl ring-1 ring-border" open={waiting > 0}>
        <summary className="cursor-pointer rounded-xl px-4 py-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
          All administrators ({administrators.length})
        </summary>
        <Card className="gap-0 rounded-t-none py-0 ring-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>School</TableHead>
                <TableHead>Administrator</TableHead>
                <TableHead>Password</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {administrators.map((admin) => {
                const usable = admin.user.isActive;

                return (
                  <TableRow key={admin.membershipId}>
                    <TableCell className="font-medium">{admin.school.name}</TableCell>
                    <TableCell>
                      <p>{admin.user.name}</p>
                      <p className="text-xs text-muted-foreground">{accountSummary(admin.user)}</p>
                    </TableCell>
                    <TableCell>
                      {!usable ? (
                        <StatusBadge tone="neutral">
                          Account deactivated
                        </StatusBadge>
                      ) : admin.user.mustChangePassword ? (
                        <StatusBadge tone="warning">
                          Password not set yet
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="success">
                          Set by them
                        </StatusBadge>
                      )}
                      {!admin.membershipActive ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          No longer active at this school
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        {usable ? (
                          <ResetPasswordDialog
                            name={admin.user.name}
                            signInName={signInNameOf(admin.user)}
                            reset={resetAdminPasswordAction.bind(null, admin.school.id, admin.user.id)}
                            viewer="monitor"
                          />
                        ) : null}
                      </div>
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
