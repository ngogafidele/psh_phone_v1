import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import {
  broadcastHistoryTable,
  creditRequestsTable,
  failedNoticesTable,
} from "@/lib/excel/broadcast";
import { summaryTable } from "@/lib/excel/summary";
import { SchoolRole, SmsStatus } from "@/lib/generated/prisma/enums";
import {
  BROADCAST_HISTORY_LIMIT,
  getMessagingOverview,
  getWallet,
  listBroadcasts,
  listFailedDisciplineNotices,
} from "@/lib/queries/messaging";

/**
 * The Messaging page as Excel, or as a PDF with `?format=pdf` (2026-10-27):
 * the wallet and totals, failed discipline texts (while Discipline is on),
 * the message history and the SMS requests. Administrators only, as the page
 * is; staff and a switched-off Messaging are a 404.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string }> },
) {
  const { schoolId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  // No layout covers a Route Handler, so the Messaging rule is applied here.
  if (
    !access ||
    access.role === SchoolRole.STAFF ||
    !(await canUseFeature(access, "messaging"))
  ) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const showsDiscipline = await canUseFeature(access, "discipline");

  const [overview, broadcasts, wallet, failed] = await Promise.all([
    getMessagingOverview(school.id),
    listBroadcasts(school.id),
    getWallet(school.id),
    showsDiscipline ? listFailedDisciplineNotices(school.id) : null,
  ]);

  return tableDownload(request, {
    school,
    title: "Messaging",
    filename: ["messaging"],
    tables: [
      downloadTable(
        summaryTable("Messaging Summary", [
          { label: "SMS left in the wallet", value: wallet.balance },
          { label: "Messages written", value: overview.broadcasts },
          { label: "Accepted (not yet confirmed)", value: overview.tally[SmsStatus.SENT] },
          { label: "Delivered", value: overview.tally[SmsStatus.DELIVERED] },
          { label: "Failed in the last 7 days (a resend counts once)", value: overview.failedLastWeek },
        ]),
      ),
      ...(failed && failed.total > 0
        ? [downloadTable(failedNoticesTable(failed.notices, { total: failed.total }))]
        : []),
      downloadTable(
        broadcastHistoryTable(broadcasts, { limited: broadcasts.length === BROADCAST_HISTORY_LIMIT }),
      ),
      ...(wallet.requests.length > 0 ? [downloadTable(creditRequestsTable(wallet))] : []),
    ],
  });
}
