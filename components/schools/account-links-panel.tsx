import {
  CopyAccountLinkButton,
  SendAccountLinkAgainButton,
  NewAccountLinkButton,
  DeleteAccountLinkButton,
} from "@/components/schools/account-link-buttons";
import { Badge } from "@/components/ui/badge";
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

/** "Expires in 5 hours" / "Expires in 2 days" (SM-13). */
function expiresIn(at: Date, now: Date = new Date()) {
  const hours = Math.max(1, Math.ceil((at.getTime() - now.getTime()) / 3_600_000));

  if (hours < 24) return `Expires in ${hours} ${hours === 1 ? "hour" : "hours"}`;

  const days = Math.ceil(hours / 24);
  return `Expires in ${days} ${days === 1 ? "day" : "days"}`;
}
import { AccountLinkPurpose } from "@/lib/generated/prisma/enums";
import { OPEN_LINK_LIMIT, type OpenAccountLinkRow } from "@/lib/queries/account-links";

/** The row's last email or SMS, in one line. */
function sentLine(row: OpenAccountLinkRow) {
  const last = row.lastSent;

  if (!last) {
    return row.canSend ? "Not sent yet" : "No email or mobile number";
  }

  const noun = last.via === "email" ? "Email" : "SMS";
  const verb = last.via === "email" ? "Emailed" : "Texted";

  switch (last.status) {
    case "SENT":
      return `${verb} to ${last.to}, ${formatDateTime(last.at)}`;
    case "DELIVERED":
      return `SMS delivered to ${last.to}, ${formatDateTime(last.at)}`;
    case "FAILED":
      return `${noun} failed: ${last.failureReason}`;
    default:
      return `${noun} to ${last.to} did not finish sending`;
  }
}

/**
 * System links, on the System Monitor's page: every account link not yet used,
 * with Copy while it works and New link when it has expired or is lost.
 * Monitors alone see links after they are issued (a decision, 2026-10-20).
 */
export function AccountLinksPanel({
  rows,
  truncated,
  currentUserId,
}: {
  rows: OpenAccountLinkRow[];
  truncated: boolean;
  currentUserId: string;
}) {
  const expired = rows.filter((row) => row.expired).length;

  return (
    <section aria-labelledby="system-links" className="space-y-4">
      <div className="space-y-1">
        <h2 id="system-links" className="text-lg font-semibold tracking-tight">
          System links
        </h2>
        <p className="text-sm text-muted-foreground">
          {rows.length === 0
            ? "No account links are waiting to be used."
            : `${rows.length} waiting to be used${expired > 0 ? `, ${expired} expired` : ""}. Each lets one person choose their password, works once, and expires 72 hours after it is issued.`}
        </p>
      </div>

      {rows.length > 0 ? (
        <Card className="gap-0 py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>For</TableHead>
                <TableHead>Link</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="align-top">
                    <p className="font-medium">{row.userName}</p>
                    <p className="text-xs text-muted-foreground">{row.account}</p>
                    <p className="text-xs text-muted-foreground">
                      {row.access.length > 0 ? row.access.join(", ") : "No school access"}
                    </p>
                  </TableCell>
                  <TableCell className="align-top">
                    <div className="space-y-1.5">
                      <Badge variant="outline">
                        {row.purpose === AccountLinkPurpose.SETUP ? "New account" : "Password reset"}
                      </Badge>
                      {row.url ? (
                        <div className="flex max-w-md items-center gap-2">
                          <code className="min-w-0 flex-1 truncate rounded-md bg-secondary px-2 py-1 font-mono text-xs select-all">
                            {row.url}
                          </code>
                          <CopyAccountLinkButton url={row.url} />
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          {row.expired
                            ? "Expired — issue a new link."
                            : "Cannot be shown — issue a new link."}
                        </p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="align-top">
                    <p className={row.expired ? "text-sm text-danger-strong" : "text-sm"}>
                      {row.expired ? "Expired " : ""}
                      {formatDateTime(row.expiresAt)}
                      {row.expired ? null : (
                        <span className="block font-medium">{expiresIn(row.expiresAt)}</span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Issued by {row.issuedByName}, {formatDateTime(row.createdAt)}
                    </p>
                    <p
                      className={
                        row.lastSent?.status === "FAILED"
                          ? "text-xs text-warning-strong"
                          : "text-xs text-muted-foreground"
                      }
                    >
                      {sentLine(row)}
                    </p>
                  </TableCell>
                  <TableCell className="align-top">
                    <div className="flex flex-wrap justify-end gap-2">
                      {row.userId !== currentUserId && row.url && row.canSend && !row.expired ? (
                        <SendAccountLinkAgainButton userId={row.userId} />
                      ) : null}
                      {row.userId === currentUserId ? null : (
                        <NewAccountLinkButton
                          userId={row.userId}
                          name={row.userName}
                          expired={row.expired}
                        />
                      )}
                      {row.userId === currentUserId ? null : (
                        <DeleteAccountLinkButton linkId={row.id} name={row.userName} />
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : null}

      {truncated ? (
        <p className="text-sm text-muted-foreground">
          Showing the first {OPEN_LINK_LIMIT}, soonest to expire.
        </p>
      ) : null}
    </section>
  );
}
