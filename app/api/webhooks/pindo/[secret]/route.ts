import { prisma } from "@/lib/db";
import { applyPindoReport } from "@/lib/messaging/delivery-report";
import { parseDeliveryReport, webhookSecretMatches } from "@/lib/messaging/pindo";

/**
 * Pindo's delivery reports (2026-11-03), set in Pindo's dashboard under
 * SMS → Configurations → DLR SMS Webhook URL as
 * `https://<server>/api/webhooks/pindo/<PINDO_WEBHOOK_SECRET>`.
 *
 * Public, with no session: Pindo signs nothing, so the secret in the path is
 * the only guard, and a wrong one is answered like any missing page. A report
 * changes at most one Pindo message still SENT (`applyPindoReport`).
 *
 * Production and testing share one Pindo account and its one webhook URL, so
 * this server also receives reports for the other server's messages. Those
 * match nothing here and are answered 200 all the same: Pindo has nothing to
 * retry, and the other server's sweep asks Pindo for them instead.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404 });

export async function POST(
  request: Request,
  context: { params: Promise<{ secret: string }> },
) {
  const { secret } = await context.params;

  if (!webhookSecretMatches(secret, process.env.PINDO_WEBHOOK_SECRET)) {
    return notFound();
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const report = parseDeliveryReport(body);

  if (!report) {
    return new Response("Bad request", { status: 400 });
  }

  try {
    await applyPindoReport(prisma, report, new Date());
  } catch (error) {
    // A 500 lets Pindo try again, if it does; the sweep catches it otherwise.
    console.error(`[sms:pindo-webhook] ${report.smsId}`, error);
    return new Response("Could not record the report", { status: 500 });
  }

  return Response.json({ ok: true });
}

/** Anything but POST is not a route here. */
export const GET = notFound;
